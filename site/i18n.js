import ar from "./translations/ar.json";
import en from "./translations/en.json";
import fr from "./translations/fr.json";
import it from "./translations/it.json";
import pt from "./translations/pt.json";

export const supportedLanguages = [
  { code: "pt", name: "Português" },
  { code: "en", name: "English" },
  { code: "fr", name: "Français" },
  { code: "it", name: "Italiano" },
  { code: "ar", name: "العربية" },
];

const dictionaries = { ar, en, fr, it, pt };

export function preferredLanguage(languages) {
  for (const locale of languages) {
    const code = locale.toLowerCase().split(/[-_]/)[0];
    if (supportedLanguages.some(language => language.code === code)) return code;
  }
  return "en";
}

export function translate(language, key, values = {}) {
  const message = dictionaries[language]?.[key] ?? dictionaries.en[key] ?? dictionaries.pt[key] ?? key;
  return message.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? `{${name}}`));
}
