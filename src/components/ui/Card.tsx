import type { HTMLAttributes, ReactNode } from 'react';

interface Props extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: string;
  as?: 'section' | 'div' | 'article';
  children?: ReactNode;
}

/** Card surface: brand-800 text on white = 14.19:1. */
export default function Card({ title, as: Tag = 'section', className = '', children, ...rest }: Props) {
  return (
    <Tag className={`rounded-card bg-white p-4 text-brand-800 shadow-card ${className}`} {...rest}>
      {title && <h2 className="mb-2 text-lg font-bold">{title}</h2>}
      {children}
    </Tag>
  );
}
