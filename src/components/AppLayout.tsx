import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { Calculator, CalendarDays, Clock3, Download, Ellipsis, LogOut, Moon, PieChart, ReceiptText, RefreshCw, Shield, Sun, Trash2, UserRound, Users, type LucideIcon } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useFinance } from "@/context/FinanceContext";
import { useTheme } from "@/context/ThemeContext";
import { checkAdmin } from "@/services/admin";
import { saveProfileName } from "@/services/data";
import { supabase } from "@/services/supabase";
import { InstallApp } from "@/components/InstallApp";
import { order, Skeleton } from "@/components/motion";
import { GuideProvider } from "@/components/GuideCoach";
import { Button, Field, Input, Modal } from "@/components/ui";
import { cx } from "@/lib/utils";

interface Section {
  to: string;
  label: string;
  short: string;
  icon: LucideIcon;
  end: boolean;
  /** Para que serve, em uma frase. Aparece no menu "Mais". */
  hint?: string;
}

/** No celular, as quatro primeiras ficam na barra de baixo e o resto vai para "Mais". */
const items: Section[] = [
  { to: "/", label: "Calendário", short: "Calendário", icon: CalendarDays, end: true, hint: "O que entrou e saiu em cada dia" },
  { to: "/ponto", label: "Ponto do trabalho", short: "Ponto", icon: Clock3, end: false, hint: "Entrada, descanso, saída e folgas" },
  { to: "/compromissos", label: "Contas fixas", short: "Fixas", icon: ReceiptText, end: false, hint: "O que se repete e o que falta pagar" },
  { to: "/conjunto", label: "Juntos", short: "Juntos", icon: Users, end: false, hint: "As contas de quem mora com você" },
  { to: "/grafico", label: "Gráfico", short: "Gráfico", icon: PieChart, end: false, hint: "Para onde vai o seu dinheiro" },
  { to: "/calculadora", label: "Calculadora", short: "Calcular", icon: Calculator, end: false, hint: "Uma conta rápida, sem sair daqui" },
  { to: "/lixeira", label: "Lixeira", short: "Lixeira", icon: Trash2, end: false, hint: "O que você apagou e pode recuperar" },
];

const TABS = 4;

export function AppLayout() {
  const { session } = useAuth();
  const { profile, refresh, loading, error } = useFinance();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [name, setName] = useState(profile?.fullName ?? "");

  useEffect(() => {
    if (!session) {
      setAdmin(false);
      return;
    }
    void checkAdmin().then(setAdmin).catch(() => setAdmin(false));
  }, [session]);

  async function logout() {
    await supabase.auth.signOut();
    navigate("/entrar");
  }

  const sections: Section[] = admin ? [...items, { to: "/admin", label: "Cadastros", short: "Cadastros", icon: Shield, end: false, hint: "As pessoas que usam o Contas" }] : items;
  const tabs = sections.slice(0, TABS);
  const rest = sections.slice(TABS);
  const tabIndex = tabs.findIndex((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to)));
  const current = tabIndex === -1 ? TABS : tabIndex;

  function editProfile() {
    setName(profile?.fullName ?? "");
    setMore(false);
    setProfileOpen(true);
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-ink">
      <div className="px-5 py-5">
        <p className="text-lg font-semibold">Contas</p>
        <p className="text-xs text-sidebar-muted">Clareza do seu dinheiro</p>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {sections.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cx("press flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm", isActive ? "bg-sidebar-active text-white" : "text-sidebar-muted hover:bg-white/5 hover:text-sidebar-ink")}>
            <item.icon size={18} />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4">
        <InstallApp>{(open) => <button type="button" className="press mb-3 flex min-h-10 w-full items-center gap-3 rounded-xl bg-white/10 px-3 text-sm" onClick={open}><Download size={18} /> Baixar o app</button>}</InstallApp>
        <button className="w-full truncate text-left text-xs text-sidebar-muted" onClick={editProfile}>{profile?.fullName || session?.user.email}</button>
        <button className="mt-3 flex items-center gap-2 text-sm text-sidebar-muted" onClick={() => void logout()}><LogOut size={16} /> Sair</button>
      </div>
    </div>
  );

  return (
    <GuideProvider>
    <div className="min-h-[100dvh] bg-canvas text-ink">
      <aside className="fixed inset-y-0 left-0 hidden w-64 bg-sidebar pb-[var(--safe-bottom)] pt-[var(--safe-top)] lg:block">{sidebar}</aside>
      <div className="lg:pl-64">
        <header className="[@media(max-height:500px)]:static sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-canvas/90 px-3 py-2 backdrop-blur sm:px-4 sm:py-3 md:px-8" style={{ paddingTop: "calc(var(--safe-top) + 0.5rem)" }}>
          <p className="font-semibold lg:hidden">Contas</p>
          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button variant="secondary" className="min-h-10 px-3 py-2" onClick={() => navigate("/?novo=recebido")}>Recebi</Button>
            <Button className="min-h-10 px-3 py-2" onClick={() => navigate("/?novo=gasto")}>Gastei</Button>
            <button className="press grid h-10 w-10 place-items-center rounded-xl border border-line" onClick={() => void refresh()} aria-label="Atualizar"><RefreshCw size={16} className={loading ? "animate-spin" : ""} /></button>
            <button className="press hidden h-10 w-10 place-items-center rounded-xl border border-line sm:grid" onClick={toggle} aria-label="Alternar tema">{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
          </div>
        </header>
        <main className="px-4 pt-5 pb-[calc(8rem+var(--safe-bottom))] md:px-8 lg:pb-[calc(2.5rem+var(--safe-bottom))]">
          {loading ? <Skeleton /> : null}
          {!loading && error ? <div className="rounded-3xl border border-line bg-surface p-6 text-sm leading-6">{error}</div> : null}
          {!loading && !error ? <div key={pathname} className="rise mx-auto max-w-6xl"><Outlet /></div> : null}
        </main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface lg:hidden" style={{ paddingBottom: "var(--safe-bottom)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }} aria-label="Seções">
        <div className="relative mx-auto grid max-w-lg grid-cols-5 px-2 py-2 [@media(max-height:500px)]:max-w-2xl [@media(max-height:500px)]:py-1">
          <span aria-hidden="true" className="absolute inset-y-2 left-2 [@media(max-height:500px)]:inset-y-1 w-[calc((100%-1rem)/5)] rounded-2xl bg-accent transition-transform duration-300 ease-out" style={{ transform: `translateX(${current * 100}%)` }} />
          {tabs.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cx("press relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 [@media(max-height:500px)]:min-h-10 [@media(max-height:500px)]:flex-row rounded-2xl text-[11px] font-medium transition-colors", isActive ? "text-white" : "text-muted")}>
              <item.icon size={19} />
              {item.short}
            </NavLink>
          ))}
          <button type="button" aria-haspopup="dialog" className={cx("press relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 [@media(max-height:500px)]:min-h-10 [@media(max-height:500px)]:flex-row rounded-2xl text-[11px] font-medium transition-colors", current === TABS ? "text-white" : "text-muted")} onClick={() => setMore(true)}>
            <Ellipsis size={19} />
            Mais
          </button>
        </div>
      </nav>
      {more ? (
        <Modal title="Mais opções" onClose={() => setMore(false)}>
          <div className="space-y-1">
            {rest.map((item, index) => (
              <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setMore(false)} style={order(index)} className={({ isActive }) => cx("press row-in flex items-center gap-3 rounded-2xl p-3", isActive ? "bg-accent/10" : "hover:bg-surface-2")}>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"><item.icon size={20} /></span>
                <span className="min-w-0"><span className="block font-medium">{item.label}</span>{item.hint ? <span className="block text-sm text-muted">{item.hint}</span> : null}</span>
              </NavLink>
            ))}
          </div>
          <InstallApp>{(open) => <Button className="mt-3 min-h-12 w-full" onClick={open}><Download size={18} /> Baixar o app</Button>}</InstallApp>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-4 text-sm">
            <button type="button" className="press flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl bg-surface-2" onClick={editProfile}><UserRound size={18} /> Seu nome</button>
            <button type="button" className="press flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl bg-surface-2" onClick={toggle}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />} {theme === "dark" ? "Tema claro" : "Tema escuro"}</button>
            <button type="button" className="press flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl bg-surface-2" onClick={() => void logout()}><LogOut size={18} /> Sair</button>
          </div>
        </Modal>
      ) : null}
      {profileOpen ? (
        <Modal title="Sua conta" onClose={() => setProfileOpen(false)}>
          <form className="space-y-4" onSubmit={async (event) => { event.preventDefault(); await saveProfileName(name); await refresh(); setProfileOpen(false); }}>
            <Field label="Nome"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field>
            <p className="text-xs text-muted">{session?.user.email}</p>
            <Button type="submit">Salvar nome</Button>
          </form>
        </Modal>
      ) : null}
    </div>
    </GuideProvider>
  );
}
