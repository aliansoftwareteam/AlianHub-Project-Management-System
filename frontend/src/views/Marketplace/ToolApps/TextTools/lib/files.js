export const MAX_TEXT_FILE_MB = 5;

export async function readTextFile(file, maxMb = MAX_TEXT_FILE_MB) {
    if (file.size > maxMb * 1024 * 1024) throw Object.assign(new Error('too large'), { code: 'too_large', max: maxMb });
    return file.text();
}
