export const AUTO_ICON_PREFIX = 'favicons/';
export const AUTO_ICON_RE = /^favicons\/[a-f0-9]{64}\.(png|ico|jpg)$/;

export const isUrlOrIp = (data: string): boolean => {
  const regex =
    /^(http:\/\/www\.|https:\/\/www\.|http:\/\/|https:\/\/)?[a-z0-9]+([\-\.]{1}[a-z0-9]+)*\.[a-z]{2,5}(:[0-9]{1,5})?(\/.*)?|^((http:\/\/www\.|https:\/\/www\.|http:\/\/|https:\/\/)?([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\.){3}([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])$/i;

  return regex.test(data);
};

export const isUrl = (data: string): boolean => {
  const regex =
    /(https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|www\.[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9]+\.[^\s]{2,}|www\.[a-zA-Z0-9]+\.[^\s]{2,})/i;

  return regex.test(data);
};

const stripQueryHash = (data: string): string => data.split(/[?#]/, 1)[0];

export const isImage = (data: string): boolean => {
  return /\.(jpeg|jpg|png|ico)$/i.test(stripQueryHash(data));
};

export const isSvg = (data: string): boolean => {
  return /\.svg$/i.test(stripQueryHash(data));
};

export const isAutoIcon = (data: string): boolean => {
  return typeof data === 'string' && AUTO_ICON_RE.test(data);
};

export const isSafeAutoIcon = (data: string): boolean => {
  return isAutoIcon(data);
};
