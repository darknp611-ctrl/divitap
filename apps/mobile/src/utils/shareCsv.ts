import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** An empty file to export into. Only the newest export is kept on the phone. */
export function newExportFile(fileName: string): File {
  const dir = new Directory(Paths.cache, 'exports');
  if (dir.exists) dir.delete();
  dir.create();
  const file = new File(dir, fileName);
  file.create();
  return file;
}

/** Opens the phone's share sheet with a CSV file. */
export async function shareCsv(fileName: string, csv: string): Promise<void> {
  const file = newExportFile(fileName);
  file.write(csv);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: fileName });
}
