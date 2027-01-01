import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { invitePath } from "#constants/routes";
import { tokenIn } from "#modules/Band/inviteLink";

/**
 * «Приєднатися до гурту» (`BAND-55`): у гурт потрапляють лише на запрошення
 * лідера чи адміна. Вставити посилання сюди — шлях для застосунку з іконки: на iPhone
 * тап по посиланню відкриває Safari, а не його.
 */
export default function JoinBand() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [error, setError] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const token = tokenIn(text);
    if (token) navigate(invitePath(token));
    else setError(true);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <h1 className="text-2xl font-bold">Приєднатися до гурту</h1>
      <p className="text-sm text-muted-foreground">
        У гурт запрошує його лідер або адмін. Попросіть посилання-запрошення й вставте його сюди. Якщо вас запросили
        за поштою Google, посилання не потрібне: гурт зʼявиться сам після входу через Google.
      </p>
      <Input
        aria-label="Посилання-запрошення"
        placeholder="https://justworship.uk/invite/…"
        autoCapitalize="none"
        autoCorrect="off"
        value={text}
        aria-invalid={error}
        onChange={(event) => {
          setText(event.target.value);
          setError(false);
        }}
      />
      {error && <p className="text-sm text-red-700">Тут немає посилання-запрошення.</p>}
      <Button type="submit" className="self-start" disabled={!text.trim()}>
        Далі
      </Button>
    </form>
  );
}
