import { isImage, isSvg, isUrl } from './validators';

export const iconSource = (icon: string): string => {
  return isUrl(icon) ? icon : `/uploads/${icon}`;
};

export const iconType = (icon: string): 'image' | 'svg' | 'mdi' | 'none' => {
  if (!icon) return 'none';
  if (isImage(icon)) return 'image';
  if (isSvg(icon)) return 'svg';
  return 'mdi';
};
