import React, { useState } from 'react';
import { Menu, X, ArrowRight, User as UserIcon, FolderDown, ShieldAlert } from 'lucide-react';
import { AppUser, isVerifiedAdminUser } from '../types';
import { useLanguage } from '../utils/i18n';

interface HeaderProps {
  onStartProject: () => void;
  user: AppUser | null;
  onOpenVault: () => void;
  onSignIn: () => void;
  purchaseCount: number;
  onOpenAdmin?: () => void;
  onNavigate?: (path: string) => void;
  currentPath?: string;
}

export const Header: React.FC<HeaderProps> = ({
  onStartProject,
  user,
  onOpenVault,
  onSignIn,
  purchaseCount,
  onOpenAdmin,
  onNavigate,
  currentPath = '/',
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { lang, setLang, t } = useLanguage();
  const isOwner = isVerifiedAdminUser(user);

  const navLinks = [
    {
      name: t('Services', 'সার্ভিসেস'),
      mobileName: t('Services', 'সার্ভিসেস'),
      href: '#services',
    },
    {
      name: t('Portfolio', 'পোর্টফোলিও'),
      mobileName: t('Portfolio', 'পোর্টফোলিও'),
      href: '#portfolio',
    },
    {
      name: t('Packages', 'প্যাকেজ'),
      mobileName: t('Packages', 'প্যাকেজ'),
      href: '#packages',
    },
    {
      name: t('Software', 'সফটওয়্যার'),
      mobileName: t('Plugins & Software', 'প্লাগইন ও সফটওয়্যার'),
      href: '#plugins-software',
    },
    {
      name: t('Courses', 'কোর্স'),
      mobileName: t('Courses & Tutorials', 'কোর্স ও টিউটোরিয়াল'),
      href: '#tutorials',
    },
    {
      name: t('Team', 'টিম'),
      mobileName: t('Founder & Team', 'ফাউন্ডার ও টিম'),
      href: '/sowrov-hosen',
    },
    {
      name: t('Contact', 'যোগাযোগ'),
      mobileName: t('Contact', 'যোগাযোগ'),
      href: '/contact',
    },
  ];

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith('/')) {
      e.preventDefault();
      if (onNavigate) {
        onNavigate(href);
      } else {
        window.location.href = href;
      }
    } else if (href.startsWith('#') && currentPath !== '/') {
      e.preventDefault();
      if (onNavigate) {
        onNavigate('/');
        setTimeout(() => {
          const target = document.querySelector(href);
          target?.scrollIntoView({ behavior: 'smooth' });
        }, 120);
      }
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-xl bg-[#0B0D0C]/90 border-b border-white/[0.09] transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
        {/* Zone 1: Brand Lockup (single clean line, zero overlap) */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            if (onNavigate) {
              onNavigate('/');
            } else {
              window.location.href = '/';
            }
          }}
          className="flex items-center gap-2.5 group text-left cursor-pointer shrink-0 min-w-0"
        >
          <img
            src="/icon.png"
            alt="MirrorBook Official Logo"
            width={34}
            height={34}
            loading="eager"
            decoding="async"
            onError={(e) => {
              const target = e.currentTarget;
              if (!target.src.endsWith('/mirrorbook-logo.png')) {
                target.src = '/mirrorbook-logo.png';
              }
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain shrink-0 transition-transform duration-150 group-hover:scale-105"
          />
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#F5F7F2] group-hover:text-[#B7F34A] transition-colors leading-none whitespace-nowrap">
            {t('MirrorBook', 'মিরর বুক')}
          </span>
        </a>

        {/* Zone 2: Clean Spacious Desktop Navigation (xl+ only to guarantee zero collision/overflow) */}
        <nav
          aria-label="Primary Navigation"
          className="hidden xl:flex items-center gap-4 2xl:gap-6 shrink-0"
        >
          {navLinks.map((link) => {
            const isCurrent =
              link.href === currentPath ||
              ((currentPath === '/mirrorpos' || currentPath === '/mirrorbot') &&
                link.href === '#plugins-software');
            return (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleLinkClick(e, link.href)}
                className={`relative py-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  isCurrent
                    ? 'text-[#B7F34A] font-semibold'
                    : 'text-[#A1AAA2] hover:text-[#F5F7F2]'
                }`}
              >
                <span>{link.name}</span>
                {isCurrent && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#B7F34A]"
                  />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Desktop Actions & Verified Admin Console */}
        <div className="hidden xl:flex items-center gap-2 shrink-0">
          {/* Language Switcher: EN / বাংলা */}
          <div
            role="group"
            aria-label="Language switcher"
            className="flex items-center rounded-lg bg-[#121614] border border-white/[0.09] p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                lang === 'en'
                  ? 'bg-[#B7F34A] text-[#0B0D0C]'
                  : 'text-[#A1AAA2] hover:text-[#F5F7F2]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`px-2 py-1 text-[11px] font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                lang === 'bn'
                  ? 'bg-[#B7F34A] text-[#0B0D0C]'
                  : 'text-[#A1AAA2] hover:text-[#F5F7F2]'
              }`}
            >
              বাংলা
            </button>
          </div>

          {/* Studio Owner Console Access — strictly visible ONLY when logged in with Admin Gmail */}
          {isOwner && onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-semibold text-amber-300 transition-all cursor-pointer whitespace-nowrap shrink-0"
              title={t('Studio Owner Console', 'অ্যাডমিন প্যানেল')}
            >
              <ShieldAlert size={13} className="text-amber-400 shrink-0" />
              <span>{t('Admin', 'অ্যাডমিন')}</span>
            </button>
          )}

          {/* Customer Account / Sign In */}
          {user ? (
            <button
              type="button"
              onClick={onOpenVault}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#171C19] hover:bg-[#1E2521] border border-white/[0.09] hover:border-[#B7F34A]/40 text-xs text-[#F5F7F2] transition-all cursor-pointer group whitespace-nowrap shrink-0"
              title={t('My Account', 'আমার অ্যাকাউন্ট')}
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  className="w-6 h-6 rounded-lg object-cover border border-[#B7F34A]/60 shrink-0"
                />
              ) : (
                <div className="w-6 h-6 rounded-lg bg-[#B7F34A] text-[#0B0D0C] text-[10px] font-bold flex items-center justify-center shrink-0">
                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <span className="font-medium group-hover:text-[#B7F34A] transition-colors">
                {t('Account', 'অ্যাকাউন্ট')}
              </span>
              {purchaseCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-[#B7F34A] text-[#0B0D0C] text-[10px] font-bold tabular-nums leading-none">
                  {purchaseCount}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl glossy-btn-secondary text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserIcon size={13} className="text-[#B7F34A] shrink-0" />
              <span>{t('Sign In', 'সাইন ইন')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onStartProject}
            className="px-3.5 py-2 text-xs glossy-btn rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t('Start Project', 'প্রজেক্ট শুরু')}</span>
            <ArrowRight size={13} className="shrink-0" />
          </button>
        </div>

        {/* Mobile & Tablet (< xl) Quick Language, Account & Menu Toggle */}
        <div className="flex xl:hidden items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Mobile language switcher"
            className="flex items-center rounded-xl bg-[#171C19] border border-white/[0.09] p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`min-h-[34px] px-2 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                lang === 'en' ? 'bg-[#B7F34A] text-[#0B0D0C]' : 'text-[#A1AAA2]'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`min-h-[34px] px-2 text-[11px] font-bold rounded-lg transition-colors cursor-pointer ${
                lang === 'bn' ? 'bg-[#B7F34A] text-[#0B0D0C]' : 'text-[#A1AAA2]'
              }`}
            >
              বাংলা
            </button>
          </div>

          {user ? (
            <button
              type="button"
              onClick={onOpenVault}
              className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-[#171C19] border border-white/[0.09] text-[#B7F34A] cursor-pointer"
              title={t('My Account', 'আমার অ্যাকাউন্ট')}
              aria-label={t('My Account', 'আমার অ্যাকাউন্ট')}
            >
              <FolderDown size={18} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-[#171C19] border border-white/[0.09] text-[#F5F7F2] cursor-pointer"
              title={t('Sign In', 'সাইন ইন')}
              aria-label={t('Sign In', 'সাইন ইন')}
            >
              <UserIcon size={18} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl text-[#A1AAA2] hover:text-[#F5F7F2] hover:bg-white/[0.05] transition-colors cursor-pointer"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Menu Drawer (< xl) */}
      {mobileMenuOpen && (
        <div className="xl:hidden max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain border-b border-white/[0.09] bg-[#121614]/98 backdrop-blur-2xl px-4 sm:px-6 py-4 space-y-4">
          <div className="flex flex-col space-y-1">
            {navLinks.map((link) => {
              const isCurrent =
                link.href === currentPath ||
                ((currentPath === '/mirrorpos' || currentPath === '/mirrorbot') &&
                  link.href === '#plugins-software');
              return (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    setMobileMenuOpen(false);
                    handleLinkClick(e, link.href);
                  }}
                  className={`text-sm font-medium transition-colors px-3 py-2.5 min-h-[44px] flex items-center rounded-xl ${
                    isCurrent
                      ? 'text-[#0B0D0C] bg-[#B7F34A] font-semibold'
                      : 'text-[#A1AAA2] hover:text-[#F5F7F2] hover:bg-white/[0.05]'
                  }`}
                >
                  {link.mobileName}
                </a>
              );
            })}
          </div>

          <div className="pt-3 border-t border-white/[0.09] space-y-2.5">
            {isOwner && onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAdmin();
                }}
                className="w-full min-h-[44px] py-2.5 text-center text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-500/30 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldAlert size={14} className="text-amber-400" />
                <span>{t('Studio Owner Console', 'অ্যাডমিন প্যানেল')}</span>
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenVault();
                }}
                className="w-full min-h-[44px] py-2.5 text-center text-xs font-semibold text-[#F5F7F2] bg-[#171C19] border border-white/[0.09] rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <FolderDown size={14} className="text-[#B7F34A]" />
                <span>
                  {t(
                    `My Account Dashboard (${purchaseCount} items)`,
                    `আমার অ্যাকাউন্ট ভল্ট (${purchaseCount}টি আইটেম)`
                  )}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignIn();
                }}
                className="w-full min-h-[44px] py-2.5 text-center text-xs font-semibold text-[#F5F7F2] bg-[#171C19] border border-white/[0.09] rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserIcon size={14} className="text-[#B7F34A]" />
                <span>{t('Sign In / Create Account', 'সাইন ইন / নতুন অ্যাকাউন্ট')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onStartProject();
              }}
              className="w-full min-h-[44px] py-3 text-center text-xs glossy-btn rounded-xl cursor-pointer"
            >
              {t('Start a Project', 'প্রজেক্ট শুরু করুন')}
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
