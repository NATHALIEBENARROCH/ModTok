import AsyncStorage from '@react-native-async-storage/async-storage';
import { Asset } from 'expo-asset';
import type { ImageSourcePropType } from 'react-native';
import type { TryOnCategory } from './tryOn';

/**
 * The people anyone can try clothes on. They were made with AI for ModTok and are not real people.
 * Each has a second photo in shorts, used for dresses, skirts, shorts and trousers: over long
 * trousers, the AI keeps the trousers under a dress.
 */
export type TryOnModel = {
  id: string;
  group: 'women' | 'men';
  face: ImageSourcePropType;
  photo: number;
  bareLegs: number;
};

export const TRY_ON_MODELS: TryOnModel[] = [
  { id: 'w1', group: 'women', face: require('../../assets/models/w1-face.jpg'), photo: require('../../assets/models/w1.jpg'), bareLegs: require('../../assets/models/w1-legs.jpg') },
  { id: 'w2', group: 'women', face: require('../../assets/models/w2-face.jpg'), photo: require('../../assets/models/w2.jpg'), bareLegs: require('../../assets/models/w2-legs.jpg') },
  { id: 'w3', group: 'women', face: require('../../assets/models/w3-face.jpg'), photo: require('../../assets/models/w3.jpg'), bareLegs: require('../../assets/models/w3-legs.jpg') },
  { id: 'w4', group: 'women', face: require('../../assets/models/w4-face.jpg'), photo: require('../../assets/models/w4.jpg'), bareLegs: require('../../assets/models/w4-legs.jpg') },
  { id: 'w5', group: 'women', face: require('../../assets/models/w5-face.jpg'), photo: require('../../assets/models/w5.jpg'), bareLegs: require('../../assets/models/w5-legs.jpg') },
  { id: 'w6', group: 'women', face: require('../../assets/models/w6-face.jpg'), photo: require('../../assets/models/w6.jpg'), bareLegs: require('../../assets/models/w6-legs.jpg') },
  { id: 'm1', group: 'men', face: require('../../assets/models/m1-face.jpg'), photo: require('../../assets/models/m1.jpg'), bareLegs: require('../../assets/models/m1-legs.jpg') },
  { id: 'm2', group: 'men', face: require('../../assets/models/m2-face.jpg'), photo: require('../../assets/models/m2.jpg'), bareLegs: require('../../assets/models/m2-legs.jpg') },
  { id: 'm3', group: 'men', face: require('../../assets/models/m3-face.jpg'), photo: require('../../assets/models/m3.jpg'), bareLegs: require('../../assets/models/m3-legs.jpg') },
  { id: 'm4', group: 'men', face: require('../../assets/models/m4-face.jpg'), photo: require('../../assets/models/m4.jpg'), bareLegs: require('../../assets/models/m4-legs.jpg') },
  { id: 'm5', group: 'men', face: require('../../assets/models/m5-face.jpg'), photo: require('../../assets/models/m5.jpg'), bareLegs: require('../../assets/models/m5-legs.jpg') },
  { id: 'm6', group: 'men', face: require('../../assets/models/m6-face.jpg'), photo: require('../../assets/models/m6.jpg'), bareLegs: require('../../assets/models/m6-legs.jpg') },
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

const SHOWS_LEGS = ['dresses', 'skirts', 'shorts'];

/** The model's photo that suits these clothes, as a file on the phone. */
export async function modelPhoto(model: TryOnModel, category: TryOnCategory, pieces: string[] = []): Promise<string> {
  const legs = category === 'one-pieces' || category === 'bottoms'
    || pieces.some((piece) => SHOWS_LEGS.includes(piece.trim().toLowerCase()));
  const asset = Asset.fromModule(legs ? model.bareLegs : model.photo);
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri;
}
