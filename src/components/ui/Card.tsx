import type { HTMLAttributes, ReactNode } from 'react';

interface Props extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: string;
  as?: 'section' | 'div' | 'article';
  children?: ReactNode;
}

/** Card surface: brand-800 text on white = 14.19:1. */
export default function Card({ title, as: Tag = 'section', className = '', children, ...rest }: Props) {
  return (
    <Tag className={`rounded-card border border-brand-900/5 bg-white p-4 text-brand-800 shadow-card sm:p-5 ${className}`} {...rest}>
      {title && <h2 className="mb-2 font-display text-lg font-bold">{title}</h2>}
      {children}
    </Tag>
  );
}
