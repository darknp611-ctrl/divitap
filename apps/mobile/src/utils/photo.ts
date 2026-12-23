import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const SIDE = 512;

/** A centred square of at most 512x512, as JPEG in base64. The new file carries no location or camera details. */
async function toSquareJpeg(uri: string): Promise<string> {
  const full = await ImageManipulator.manipulate(uri).renderAsync();
  const side = Math.min(full.width, full.height);
  const square = ImageManipulator.manipulate(full).crop({
    originX: Math.floor((full.width - side) / 2),
    originY: Math.floor((full.height - side) / 2),
    width: side,
    height: side,
  });
  const small = await (side > SIDE ? square.resize({ width: SIDE, height: SIDE }) : square).renderAsync();
  const { base64 } = await small.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
  if (!base64) throw new Error('Picture could not be converted');
  return base64;
}

/** Opens the gallery. 'denied' when the phone refused access, null when nothing was chosen. */
export async function pickSquarePhoto(): Promise<{ readonly base64: string } | 'denied' | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return 'denied';
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (picked.canceled || !picked.assets[0]) return null;
  return { base64: await toSquareJpeg(picked.assets[0].uri) };
}
