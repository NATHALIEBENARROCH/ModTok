import AsyncStorage from '@react-native-async-storage/async-storage';
import { Asset } from 'expo-asset';
import type { ImageSourcePropType } from 'react-native';
import type { TryOnCategory } from './tryOn';

/**
 * The people anyone can try clothes on. They were made with AI for ModTok and are not real people.
 * All walk the same runway at the same size, in plain black, gray and white clothes. A new model
 * must match, or the picture jumps when someone switches from one to another.
 */
export type TryOnModel = {
  id: string;
  group: 'women' | 'men';
  face: ImageSourcePropType;
  photo: number;
};

export const TRY_ON_MODELS: TryOnModel[] = [
  { id: 'w1', group: 'women', face: require('../../assets/models/w1-face.jpg'), photo: require('../../assets/models/w1.jpg') },
  { id: 'w2', group: 'women', face: require('../../assets/models/w2-face.jpg'), photo: require('../../assets/models/w2.jpg') },
  { id: 'w3', group: 'women', face: require('../../assets/models/w3-face.jpg'), photo: require('../../assets/models/w3.jpg') },
  { id: 'w4', group: 'women', face: require('../../assets/models/w4-face.jpg'), photo: require('../../assets/models/w4.jpg') },
  { id: 'w5', group: 'women', face: require('../../assets/models/w5-face.jpg'), photo: require('../../assets/models/w5.jpg') },
  { id: 'w6', group: 'women', face: require('../../assets/models/w6-face.jpg'), photo: require('../../assets/models/w6.jpg') },
  { id: 'm1', group: 'men', face: require('../../assets/models/m1-face.jpg'), photo: require('../../assets/models/m1.jpg') },
  { id: 'm2', group: 'men', face: require('../../assets/models/m2-face.jpg'), photo: require('../../assets/models/m2.jpg') },
  { id: 'm3', group: 'men', face: require('../../assets/models/m3-face.jpg'), photo: require('../../assets/models/m3.jpg') },
  { id: 'm4', group: 'men', face: require('../../assets/models/m4-face.jpg'), photo: require('../../assets/models/m4.jpg') },
  { id: 'm5', group: 'men', face: require('../../assets/models/m5-face.jpg'), photo: require('../../assets/models/m5.jpg') },
  { id: 'm6', group: 'men', face: require('../../assets/models/m6-face.jpg'), photo: require('../../assets/models/m6.jpg') },
];

const STORAGE_KEY = 'modtok.tryOnModel';

/** The model this person picked last time, if any. */
export async function lastTryOnModel(): Promise<TryOnModel | null> {
  const id = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  return TRY_ON_MODELS.find((model) => model.id === id) ?? null;
}

export function rememberTryOnModel(model: TryOnModel) {
  AsyncStorage.setItem(STORAGE_KEY, model.id).catch(() => {});
}

// Tried on alone, these come out wrong over the models' own clothes: a jacket changes the top under
// it, and trousers stay visible below shorts. The server's outfit try-on gets them right (2 FASHN
// credits instead of 1).
const NEEDS_OUTFIT_TRY_ON = ['coats', 'jackets', 'cardigans', 'shorts', 'skirts'];

/** How to try one piece on this model. `piece` is its wardrobe category. */
export function modelTryOnCategory(model: TryOnModel, category: TryOnCategory, piece?: string | null): TryOnCategory {
  const needsOutfit = NEEDS_OUTFIT_TRY_ON.includes((piece ?? '').trim().toLowerCase())
    || (category === 'one-pieces' && model.group === 'men');
  return needsOutfit ? 'outfit' : category;
}

/** The model's photo as a file on the phone. */
export async function modelPhoto(model: TryOnModel): Promise<string> {
  const asset = Asset.fromModule(model.photo);
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri;
}
