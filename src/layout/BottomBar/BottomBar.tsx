import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  CheckIcon,
  ChevronDownIcon,
  HomeIcon,
  MagnifyingGlassIcon,
  UserGroupIcon,
  UserIcon,
} from "@heroicons/react/24/outline";

import { Routes, bandPath } from "#constants/routes";
import { useUrlBandId, type Band } from "#modules/Band/BandLayout";
import { initials } from "#modules/AuthenticatedUser/displayName";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { activeTab, songScreen, type Tab } from "./path";

/** Висота ряду вкладок; під бар сторінка лишає стільки ж + безпечну зону. */
const BAR_HEIGHT = 56;
const BAR_SPACE = `calc(${BAR_HEIGHT}px + env(safe-area-inset-bottom))`;
/** Паперове тло сторінки (`APP-19`): бар — того самого кольору. */
const PAPER = "bg-[#f8f5eb]";

/**
 * Нижній бар (`APP-5`, `APP-8`): чотири сталі вкладки, однакові на кожному
 * екрані, крім пісні — там своя шапка з «назад» (`SONG-151`). Що підсвітити,
 * бар знає з самої адреси, тож з'являється одразу, не чекаючи ні
 * користувача, ні гуртів (`APP-33`). «Гурт» щоразу відкриває аркуш гуртів
 * (`APP-43`).
 */
export default function BottomBar() {
  const { pathname } = useLocation();
  const user = useSelector((state: any) => state.user);
  const isLoading = useSelector((state: any) => state.viewConfig.globalLoader);
  const typing = useTyping();
  const [bandsOpen, setBandsOpen] = useState(false);

  if (songScreen(pathname)) return null;
  const active = activeTab(pathname);
  const tab = (name: Tab) => active === name;

  return (
    <>
      {/* Місце під бар у потоці сторінки: останній рядок не ховається під ним. */}
      <div aria-hidden className="shrink-0" style={{ height: BAR_SPACE }} />

      {isLoading && <LoadingLine />}

      <nav
        aria-label="Навігація"
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 flex border-t border-border transition-[translate,opacity] duration-200",
          PAPER,
          // Поки вводять текст, бар іде з-під пальців і з-над клавіатури (`APP-35`).
          typing && "pointer-events-none translate-y-full opacity-0"
        )}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <TabItem to={Routes.Root} active={tab("home")} label="Головна">
          <HomeIcon className="size-6" />
        </TabItem>
        <TabItem
          onClick={() => setBandsOpen(true)}
          active={tab("band")}
          label={
            <>
              Гурт
              <ChevronDownIcon className="size-3 stroke-2" />
            </>
          }
        >
          <UserGroupIcon className="size-6" />
        </TabItem>
        <TabItem to={Routes.SearchSongs} active={tab("search")} label="Пошук">
          <MagnifyingGlassIcon className="size-6" />
        </TabItem>
        <TabItem to={Routes.Preferences} active={tab("profile")} label="Профіль">
          {user ? (
            <span className="flex size-6 items-center justify-center rounded-full border border-current text-[10px] font-bold">
              {initials(user)}
            </span>
          ) : (
            <UserIcon className="size-6" />
          )}
        </TabItem>
      </nav>

      <BandsSheet open={bandsOpen} onOpenChange={setBandsOpen} bands={user?.bands ?? null} />
    </>
  );
}

/**
 * Вкладка: посилання (`to`) або кнопка (`onClick`, «Гурт»). Підсвічена —
 * темніший колір і плашка під іконкою (`APP-31`). Тап по поточній вкладці
 * нікуди не веде: посилання на ту саму адресу роутер лише замінює.
 */
function TabItem({
  to,
  onClick,
  active,
  label,
  children,
}: {
  to?: string;
  onClick?: () => void;
  active: boolean;
  label: ReactNode;
  children: ReactNode;
}) {
  const className = cn(
    "flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold",
    active ? "text-foreground" : "text-muted-foreground"
  );
  const content = (
    <>
      <span
        className={cn(
          "flex h-7 w-12 items-center justify-center rounded-full",
          active && "bg-[#e9dfc0]"
        )}
      >
        {children}
      </span>
      <span className="flex items-center gap-0.5">{label}</span>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className} style={{ height: BAR_HEIGHT }}>
        {content}
      </button>
    );
  }
  return (
    <Link
      to={to!}
      aria-current={active ? "page" : undefined}
      className={className}
      style={{ height: BAR_HEIGHT }}
    >
      {content}
    </Link>
  );
}

/**
 * Аркуш гуртів (`APP-43`): усі гурти користувача за назвою, поточний (з
 * адреси) позначений, тап — на сторінку гурту. Внизу — створити чи
 * приєднатися. Гуртів ще немає (`null`) — користувач не приїхав з сервера.
 */
function BandsSheet({
  open,
  onOpenChange,
  bands,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bands: Band[] | null;
}) {
  const navigate = useNavigate();
  const currentId = useUrlBandId();
  const go = (to: string) => {
    onOpenChange(false);
    navigate(to);
  };
  const sorted = bands && [...bands].sort((a, b) => a.name.localeCompare(b.name, "uk"));

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        aria-describedby={undefined}
        className={cn("rounded-t-[20px]", PAPER)}
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <DrawerTitle className="px-5 pt-3 pb-1 text-lg font-bold">Гурти</DrawerTitle>

        <div className="max-h-[50vh] overflow-y-auto px-2">
          {sorted === null ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">Завантаження…</p>
          ) : sorted.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">Гуртів ще немає.</p>
          ) : (
            sorted.map((band) => {
              const current = String(band.id) === currentId;
              return (
                <button
                  key={band.id}
                  type="button"
                  onClick={() => go(bandPath.home(band.id))}
                  aria-current={current ? "true" : undefined}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-base",
                    current && "bg-[#e9dfc0] font-semibold"
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{band.name}</span>
                  {current && <CheckIcon className="size-5 shrink-0" />}
                </button>
              );
            })
          )}
        </div>

        <div className="mt-2 flex gap-2 border-t border-border px-4 pt-3">
          <button
            type="button"
            onClick={() => go(Routes.CreateBand)}
            className="flex-1 rounded-xl border border-border py-2.5 text-sm font-semibold"
          >
            Створити новий гурт
          </button>
          <button
            type="button"
            onClick={() => go(Routes.JoinBand)}
            className="flex-1 rounded-xl border border-border py-2.5 text-sm font-semibold"
          >
            Приєднатися до гурту
          </button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/**
 * Застосунок щось вантажить (`APP-33`): тонка смужка згори екрана, під
 * системним статус-баром. На самому барі індикатора немає — вкладки не
 * міняються й не блокуються.
 */
function LoadingLine() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 z-50 h-0.5 animate-pulse bg-foreground/40"
      style={{ top: "env(safe-area-inset-top)" }}
    />
  );
}

/** Чи вводять зараз текст — тоді на телефоні відкрита клавіатура. */
function useTyping() {
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    // `focusout` приходить раніше, ніж фокус сяде на нове поле, тож активний
    // елемент перевіряємо вже після того, як подія відбулась.
    const check = () =>
      setTimeout(() => setTyping(isTextField(document.activeElement)));
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", check);
    return () => {
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", check);
    };
  }, []);

  return typing;
}

const NOT_TEXT = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "file", "color"]);

function isTextField(el: Element | null) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && !NOT_TEXT.has(el.type);
}
