/** Невидимий шматок тексту пісні для підкладок: займає місце, як справжній, але в скопійоване не потрапляє (`attr()`, а не вузол тексту). */
export const Ghost = ({ text }: { text: string }) => <span data-text={text} className="before:content-[attr(data-text)]" />;
