import { useEffect, useState } from 'react';
import { Icon } from '../../UI';
import { iconParser, iconSource, iconType } from '../../../utility';
import { useT } from '../../../i18n';
import classes from './BookmarkIcon.module.css';

interface Props {
  icon: string;
  name: string;
}

/**
 * Shared bookmark/app icon renderer. Image load failures fall back to a
 * neutral MDI icon instead of a broken image. The key on the image resets the
 * failure state when the icon path changes (e.g. after a refresh).
 */
export const BookmarkIcon = ({ icon, name }: Props): JSX.Element => {
  const t = useT();
  const [broken, setBroken] = useState(false);
  const type = iconType(icon);

  useEffect(() => {
    setBroken(false);
  }, [icon]);

  if (type === 'image' && !broken) {
    return (
      <div className={classes.BookmarkIcon}>
        <img
          key={icon}
          src={iconSource(icon)}
          alt={t('bookmarks.iconAlt', { name })}
          className={classes.CustomIcon}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
        />
      </div>
    );
  }

  if (type === 'svg' && !broken) {
    return (
      <div className={classes.BookmarkIcon}>
        <svg
          data-src={iconSource(icon)}
          fill="var(--color-primary)"
          className={classes.BookmarkIconSvg}
        ></svg>
      </div>
    );
  }

  return (
    <div className={classes.BookmarkIcon} title={t('bookmarks.faviconBroken')}>
      <Icon icon={iconParser('link-variant')} />
    </div>
  );
};
