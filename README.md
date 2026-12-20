# Nawyki

**Aplikacja: https://bardwal.github.io/Habits/** (wielkość liter ma znaczenie)

Prosta aplikacja na telefon (Android) do śledzenia nawyków:

- **Papierosy – tryb „rzucam”**: przycisk *Zapaliłem* (z wyborem sytuacji: kawa, stres, …),
  przycisk *Mam ochotę, ale nie palę* (liczy wygrane z ochotą), odliczanie do dnia rzucenia,
  a potem licznik czasu bez papierosa.
- **Własne liczniki**: ile razy dziennie coś robisz (np. szklanki wody).
- **Analiza**: ostatnie 14 dni, rozkład godzinowy, najczęstsze sytuacje, historia z możliwością usuwania wpisów.
- **Kopia zapasowa**: eksport/import pliku JSON (np. na Dysk Google).

Wszystkie dane zostają w telefonie (pamięć przeglądarki). Nic nie jest wysyłane na serwer.

## Instalacja na telefonie

1. Otwórz https://bardwal.github.io/Habits/ w Chrome na Androidzie.
2. Menu ⋮ → **Zainstaluj aplikację** / **Dodaj do ekranu głównego**.

## Technicznie

Czysty HTML/CSS/JavaScript, bez narzędzi do budowania. PWA (manifest + service worker – działa offline).

| Plik | Co robi |
|---|---|
| `index.html` | szkielet strony |
| `app.js` | cała logika: dane, widoki, statystyki |
| `style.css` | wygląd |
| `sw.js` | tryb offline i aktualizacje |
| `manifest.webmanifest`, `icons/` | instalacja jako aplikacja |

Uruchomienie lokalnie: `python3 -m http.server` w tym folderze i otwórz http://localhost:8000.

## Plan

- [x] v0.1 – licznik papierosów z sytuacjami, „mam ochotę”, własne liczniki, kopia zapasowa
- [ ] zaoszczędzone pieniądze, rekord najdłuższej przerwy
- [ ] codzienne zdjęcie z nakładką poprzedniego, galeria, timelapse
- [ ] analiza: grudzień vs styczeń, dni tygodnia
