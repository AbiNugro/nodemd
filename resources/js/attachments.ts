import { uid, type Attachment } from './types';

export const imageFile = /^.+\.(png|jpe?g|webp|gif|avif|bmp)$/i;
export const attachmentTypes =
    '.png,.jpg,.jpeg,.webp,.gif,.avif,.bmp,.pdf,.txt,.csv,.json,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.mp3,.wav,.mp4,.webm';
const extensions = new Set(attachmentTypes.split(','));
export const supported = (name: string) =>
    name.lastIndexOf('.') > 0 &&
    name.length <= 255 &&
    !/[\\/\p{Cc}]/u.test(name) &&
    extensions.has(name.slice(name.lastIndexOf('.')).toLowerCase());

export async function readAttachment(file: File, space: string, parent: string): Promise<Attachment> {
    if (!supported(file.name) || !file.size || file.size > 10485760)
        throw Error(file.name + ' must be a supported, non-empty file up to 10 MB.');
    const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string).split(',')[1]);
        reader.onerror = () => reject(Error('Unable to read ' + file.name));
        reader.readAsDataURL(file);
    });
    return { id: uid(), name: file.name, parent, space, file: data };
}

export function addAttachment(files: Attachment[], item: Attachment, policy = 'Keep both') {
    const siblings = files.filter((a) => a.space === item.space && a.parent === item.parent);
    const existing = siblings.find((a) => a.name === item.name);
    if (existing) {
        if (policy === 'Skip') return false;
        if (policy === 'Replace existing') files.splice(files.indexOf(existing), 1);
        else {
            const dot = item.name.lastIndexOf('.');
            const extension = item.name.slice(dot);
            const base = item.name.slice(0, dot);
            for (let i = 2; siblings.some((a) => a.name === item.name); i++) {
                const suffix = ' (' + i + ')' + extension;
                item.name = base.slice(0, 255 - suffix.length) + suffix;
            }
        }
    }
    files.push(item);
    return true;
}

export function attachmentLink(name: string) {
    const url = encodeURIComponent(name).replaceAll('(', '%28').replaceAll(')', '%29');
    return (imageFile.test(name) ? '!' : '') + '[' + name.replace(/[[\]]/g, '\\$&') + '](' + url + ')';
}
