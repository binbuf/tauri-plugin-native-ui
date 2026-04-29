import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface GapCardProps {
  title: string;
  body: string;
  icon: ReactNode;
  to: string;
  linkLabel: string;
}

export function GapCard({ title, body, icon, to, linkLabel }: GapCardProps) {
  return (
    <Link to={to} className="gap-card">
      <span className="gap-card__icon" aria-hidden="true">
        {icon}
      </span>
      <h3 className="gap-card__title">{title}</h3>
      <p className="gap-card__body">{body}</p>
      <span className="gap-card__link">{linkLabel} →</span>
    </Link>
  );
}
