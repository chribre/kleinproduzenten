// Groups: pages and actions. All only for signed-in users.
//
//   POST /gruppen                           found a group
//   GET  /gruppen/3                         group page (members only)
//   POST /gruppen/3/einladen                invite by username (founder)
//   POST /gruppen/3/annehmen                accept an invitation
//   POST /gruppen/3/verlassen               decline an invitation or leave
//   POST /gruppen/3/entfernen/7             remove a member (founder)
//   POST /gruppen/3/loeschen                delete the group (founder)
//   POST /gruppen/3/bild                    upload or remove the group picture (founder)
//   POST /gruppen/3/gesuche                 write a request ("Suche Erdbeeren")
//   POST /gruppen/3/gesuche/9/loeschen      delete a request (author or founder)

import { Hono, type Context } from 'hono';
import { requireUser } from '../auth/sessions.ts';
import { layout, notFound } from '../views/layout.ts';
import { groupPage } from '../views/groups.ts';
import { deleteImage, filesFrom, saveImage } from '../uploads.ts';
import {
  acceptInvite,
  createGroup,
  createPost,
  deleteGroup,
  deletePost,
  getGroup,
  invite,
  isMember,
  listMembers,
  listPosts,
  MAX_POST_LENGTH,
  removeMember,
  setGroupImage,
} from './repository.ts';

export const groupRoutes = new Hono();
groupRoutes.use('/gruppen/*', requireUser);
groupRoutes.use('/gruppen', requireUser);

const ID = '{[0-9]+}';

async function readText(c: { req: { parseBody: () => Promise<Record<string, unknown>> } }) {
  const form = await c.req.parseBody();
  return (name: string, max: number) => String(form[name] ?? '').trim().slice(0, max);
}

groupRoutes.post('/gruppen', async (c) => {
  const field = await readText(c);
  const name = field('name', 60);
  if (name.length < 2) return c.redirect('/uebersicht#gruppen');
  const id = await createGroup(c.get('user')!.id, name, field('description', 500));
  return c.redirect(`/gruppen/${id}`);
});

// The group page; errors from a failed invitation or request appear at their form
async function showGroup(c: Context, errors: { invite?: string; post?: string; image?: string } = {}) {
  const user = c.get('user')!;
  const group = await getGroup(Number(c.req.param('id')));
  if (!group || !(await isMember(group.id, user.id))) {
    return c.html(layout({ title: 'Nicht gefunden', user, body: notFound() }), 404);
  }
  const body = groupPage({ group, viewer: user, members: await listMembers(group.id), posts: await listPosts(group.id), errors });
  return c.html(layout({ title: group.name, user, body }), errors.invite || errors.post || errors.image ? 400 : 200);
}

groupRoutes.get(`/gruppen/:id${ID}`, (c) => showGroup(c));

// Only the founder: returns the group, or null
async function ownGroup(groupId: number, userId: number) {
  const group = await getGroup(groupId);
  return group && group.owner_id === userId ? group : null;
}

groupRoutes.post(`/gruppen/:id${ID}/einladen`, async (c) => {
  const group = await ownGroup(Number(c.req.param('id')), c.get('user')!.id);
  if (!group) return c.redirect('/uebersicht');
  const error = await invite(group.id, (await readText(c))('username', 40));
  if (error) return showGroup(c, { invite: error });
  return c.redirect(`/gruppen/${group.id}#mitglieder`);
});

groupRoutes.post(`/gruppen/:id${ID}/annehmen`, async (c) => {
  const id = Number(c.req.param('id'));
  await acceptInvite(id, c.get('user')!.id);
  return c.redirect(`/gruppen/${id}`);
});

groupRoutes.post(`/gruppen/:id${ID}/verlassen`, async (c) => {
  const images = await removeMember(Number(c.req.param('id')), c.get('user')!.id);
  for (const image of images) await deleteImage(image);
  return c.redirect('/uebersicht#gruppen');
});

groupRoutes.post(`/gruppen/:id${ID}/entfernen/:userId${ID}`, async (c) => {
  const group = await ownGroup(Number(c.req.param('id')), c.get('user')!.id);
  if (group) {
    const images = await removeMember(group.id, Number(c.req.param('userId')));
    for (const image of images) await deleteImage(image);
  }
  return c.redirect(`/gruppen/${c.req.param('id')}#mitglieder`);
});

groupRoutes.post(`/gruppen/:id${ID}/loeschen`, async (c) => {
  const group = await ownGroup(Number(c.req.param('id')), c.get('user')!.id);
  if (group) {
    const images = await deleteGroup(group.id);
    for (const image of images) await deleteImage(image);
  }
  return c.redirect('/uebersicht#gruppen');
});

groupRoutes.post(`/gruppen/:id${ID}/bild`, async (c) => {
  const group = await ownGroup(Number(c.req.param('id')), c.get('user')!.id);
  if (!group) return c.redirect('/uebersicht#gruppen');
  const form = await c.req.parseBody();
  const file = filesFrom(form['image'])[0];
  let path: string | null = null;
  if (file) {
    const upload = await saveImage(file);
    if (!upload.ok) return showGroup(c, { image: upload.error });
    path = upload.path;
  } else if (form['remove'] !== 'on') {
    return c.redirect(`/gruppen/${group.id}`);
  }
  const old = await setGroupImage(group.id, path);
  if (old) await deleteImage(old);
  return c.redirect(`/gruppen/${group.id}`);
});

groupRoutes.post(`/gruppen/:id${ID}/gesuche`, async (c) => {
  const id = Number(c.req.param('id'));
  const body = (await readText(c))('body', MAX_POST_LENGTH);
  if (!body || !(await isMember(id, c.get('user')!.id))) return c.redirect(`/gruppen/${id}`);
  const error = await createPost(id, c.get('user')!.id, body);
  if (error) return showGroup(c, { post: error });
  return c.redirect(`/gruppen/${id}#gesuche`);
});

groupRoutes.post(`/gruppen/:id${ID}/gesuche/:postId${ID}/loeschen`, async (c) => {
  await deletePost(Number(c.req.param('postId')), c.get('user')!.id);
  return c.redirect(`/gruppen/${c.req.param('id')}#gesuche`);
});
