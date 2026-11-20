import { Link } from 'react-router-dom';
import { useLang } from '../context/LangContext';

const T = {
  en: { title: '404 — Page not found', back: 'Back to the home page' },
  fr: { title: '404 — Page introuvable', back: "Retour à l'accueil" },
};

export default function NotFound() {
  const { lang } = useLang();
  const t = T[lang as keyof typeof T] ?? T.en;
  return (
    <main>
      <h1>{t.title}</h1>
      <Link to="/">{t.back}</Link>
    </main>
  );
}
