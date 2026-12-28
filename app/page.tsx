"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, BookOpen, HeartPulse, Stethoscope, UserRound, Users, type LucideIcon } from "lucide-react";
import Starfield from "@/components/landing/Starfield";
import { useSync } from "@/components/SyncProvider";
import { ACCOUNT_TYPES, type AccountType } from "@/lib/roles";

const ACCOUNT_ICONS: Record<AccountType, LucideIcon> = { child: HeartPulse, adult: UserRound, parent: Users, physician: Stethoscope, researcher: BookOpen };

export default function Home() {
  const router = useRouter();
  const { user, ready } = useSync();
  const [choosingType, setChoosingType] = useState(false);

  useEffect(() => { if (ready && user) router.replace("/chat"); }, [ready, user, router]);

  if (ready && user) return null;
  return <main className="lp home-entry">
    <header className="lpnav">
      <Link href="/" className="logo" aria-label="Onconverse"><span className="mark"><i /></span>Onconverse</Link>
      <span className="grow" />
      <Link href="/info" className="pbtn dark">About Onconverse <ArrowUpRight size={15} /></Link>
    </header>
    <section className="entry-hero">
      <Starfield tone="bright" />
      <div className="entry-copy">
        <div className="eyebrow">A place to understand your care</div>
        <h1 className="display"><span>Clear answers,</span><span>at your pace.</span></h1>
        <p>Learn about scans, procedures and medical words with explanations made for you and your family.</p>
      </div>
      <div className="entry-actions">
        <Link href="/account" className="entry-option">
          <span className="entry-number">01</span><span><b>Sign in</b><small>Go to your account and conversations</small></span><ArrowRight size={20} />
        </Link>
        <button className="entry-option" onClick={() => setChoosingType(v => !v)} aria-expanded={choosingType}>
          <span className="entry-number">02</span><span><b>Create an account</b><small>Choose the account that fits you</small></span><ArrowRight size={20} />
        </button>
      </div>
      {choosingType && <div className="entry-types" aria-label="Choose account type">
        {ACCOUNT_TYPES.filter(t => t.id !== "adult").map(t => {
          const Icon = ACCOUNT_ICONS[t.id];
          return <Link key={t.id} href={`/account?new=1&type=${t.id}`} className="entry-type">
            <Icon size={20} /><span><b>{t.id === "child" ? "Patient" : t.label}</b><small>{t.who}</small></span><ArrowUpRight size={15} />
          </Link>;
        })}
      </div>}
      <p className="platform-disclosure" role="note">By creating an account or continuing as a guest, you acknowledge that Onconverse is an AI-powered research prototype for general education, not medical advice or a replacement for your care team. Questions and relevant profile details are sent to AI providers to generate answers. Signed-in account data and saved chats are stored for account sync; guest data stays in this browser. No research data is shared unless you separately opt in. <Link href="/privacy">Read Privacy and data</Link>.</p>
      <div className="entry-guest">Or use as guest <Link href="/chat">Continue without an account <ArrowRight size={14} /></Link></div>
    </section>
    <footer className="lpfoot"><span>Onconverse is a research prototype for general education, not medical advice.</span><span className="grow" /><Link href="/privacy">Privacy</Link><Link href="/info">About</Link></footer>
  </main>;
}
