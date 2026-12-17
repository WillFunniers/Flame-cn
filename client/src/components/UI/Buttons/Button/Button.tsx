import { ReactNode } from 'react';
import classes from './Button.module.css';

interface Props {
  children: ReactNode;
  click?: any;
  type?: 'submit' | 'button' | 'reset';
  disabled?: boolean;
  ariaLabel?: string;
}

export const Button = (props: Props): JSX.Element => {
  const {
    children,
    click,
    type = 'submit',
    disabled = false,
    ariaLabel,
  } = props;

  return (
    <button
      className={classes.Button}
      type={type}
      disabled={disabled}
      aria-label={ariaLabel}
      onClick={click ? click : () => {}}
    >
      {children}
    </button>
  );
};
