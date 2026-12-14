import { Link } from "react-router-dom";

import { SUPPORT_TELEGRAM_URL } from "#components";

/**
 * Політика конфіденційності — відкрита без входу. Google вимагає її адресу,
 * щоб застосунок із входом через Google вийшов з режиму тестування.
 */
export default function Privacy() {
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-4 px-6 py-10 text-sm leading-relaxed">
      <h1 className="text-2xl font-bold">Конфіденційність</h1>
      <p>
        Just Worship — застосунок, з якого гурт прославлення грає пісні: акорди, слова, примітки й задуми
        учасників. Тут коротко про те, які дані він зберігає і навіщо.
      </p>

      <h2 className="mt-2 text-lg font-semibold">Що ми отримуємо від Google</h2>
      <p>
        Коли ви входите через Google, застосунок отримує ваше ім'я, адресу пошти й ідентифікатор
        Google-акаунта. Більше нічого — ні контактів, ні файлів, ні доступу до інших сервісів Google.
      </p>

      <h2 className="mt-2 text-lg font-semibold">Навіщо</h2>
      <ul className="list-disc ps-5">
        <li>ідентифікатор — щоб упізнати вас при наступному вході;</li>
        <li>ім'я — щоб учасники вашого гурту бачили, хто залишив примітку чи зараз у пісні;</li>
        <li>пошта — щоб звʼязатися з вами щодо акаунта. Іншим учасникам її не показуємо.</li>
      </ul>

      <h2 className="mt-2 text-lg font-semibold">Що ще зберігається</h2>
      <p>
        Те, що ви створюєте в застосунку: гурти, пісні, списки, примітки, особисті налаштування пісень. Це бачать
        учасники ваших гуртів — так, як це задумано в застосунку.
      </p>

      <h2 className="mt-2 text-lg font-semibold">Кому передаємо</h2>
      <p>
        Нікому. Дані не продаються й не передаються третім особам і не використовуються для реклами. Вони
        зберігаються на серверах, де працює застосунок.
      </p>

      <h2 className="mt-2 text-lg font-semibold">Видалення</h2>
      <p>
        Щоб видалити акаунт і дані про вас, напишіть у{" "}
        <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noreferrer" className="underline">
          підтримку в Telegram
        </a>
        .
      </p>

      <Link to="/login" className="mt-4 underline">
        До входу
      </Link>
    </article>
  );
}
