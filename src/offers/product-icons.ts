// Picture for offers without a photo: an OpenMoji symbol.
//
// If the offer belongs to a product from the product list and OpenMoji has a
// fitting symbol, that one is shown (public/produkte/<file>.svg), otherwise
// the symbol of the category (public/kategorien/<key>.svg).
// Sources and licence: public/produkte/LIZENZ.md.

import { categoryIconUrl } from './categories.ts';

// Product name (as in the product list) -> file name in public/produkte
const productIcons: Record<string, string> = {
  'Kartoffel': 'kartoffel', 'Frühkartoffel': 'kartoffel',
  'Zwiebel': 'zwiebel', 'Schalotte': 'zwiebel', 'Lauchzwiebel': 'zwiebel',
  'Knoblauch': 'knoblauch',
  'Spinat': 'blattgemuese', 'Mangold': 'blattgemuese', 'Grünkohl': 'blattgemuese',
  'Weißkohl': 'blattgemuese', 'Rotkohl': 'blattgemuese', 'Wirsing': 'blattgemuese',
  'Spitzkohl': 'blattgemuese', 'Chinakohl': 'blattgemuese', 'Pak Choi': 'blattgemuese',
  'Kopfsalat': 'blattgemuese', 'Eisbergsalat': 'blattgemuese', 'Pflücksalat': 'blattgemuese',
  'Feldsalat': 'blattgemuese', 'Rucola': 'blattgemuese', 'Endivie': 'blattgemuese',
  'Radicchio': 'blattgemuese', 'Postelein': 'blattgemuese', 'Portulak': 'blattgemuese',
  'Brokkoli': 'brokkoli', 'Romanesco': 'brokkoli', 'Blumenkohl': 'brokkoli',
  'Gurke': 'gurke', 'Einlegegurke': 'gurke', 'Zucchini': 'gurke',
  'Tomate': 'tomate',
  'Paprika': 'paprika',
  'Chili': 'chili',
  'Aubergine': 'aubergine',
  'Zuckermais': 'mais',
  'Buschbohne': 'erbsenschote', 'Stangenbohne': 'erbsenschote', 'Dicke Bohne': 'erbsenschote',
  'Erbse': 'erbsenschote', 'Zuckerschote': 'erbsenschote',
  'Erdbeere': 'erdbeere',
  'Heidelbeere': 'heidelbeere', 'Aronia': 'heidelbeere',
  'Süßkirsche': 'kirsche', 'Sauerkirsche': 'kirsche', 'Kornelkirsche': 'kirsche',
  'Pfirsich': 'pfirsich', 'Aprikose': 'pfirsich',
  'Apfel': 'apfel',
  'Birne': 'birne',
  'Weintraube': 'weintraube',
  'Zuckermelone': 'melone',
  'Butter': 'butter',
  'Kuchen': 'kuchen',
  'Obstbäume': 'baum',
  'Blumenzwiebeln': 'tulpe',
};

export function offerIconUrl(category: string, productName?: string | null): string {
  const file = productName ? productIcons[productName] : undefined;
  return file ? `/static/produkte/${file}.svg` : categoryIconUrl(category);
}
