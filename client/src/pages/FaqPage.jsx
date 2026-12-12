import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  Globe2,
  HelpCircle,
  MessageSquare,
  Search,
  Users
} from 'lucide-react';
import { api } from '../lib/api';
import { useChatStore } from '../store/useChatStore';
import { EmptyState } from '../components/common/EmptyState';

export function FaqPage() {
  const openChat = useChatStore((s) => s.openChat);
  const [faqs, setFaqs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get('/api/content/faqs')
      .then((res) => {
        if (!active) return;
        const list = res.faqs || [];
        setFaqs(list);
        setCategories(res.categories || []);
        if (list[0]) setOpenId(list[0].id);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faqs.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (q) {
        const hay = `${item.question} ${item.answer} ${item.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [faqs, selectedCategory, search]);

  return (
    <div className="mx-auto max-w-[1140px] px-4 py-10 sm:px-6 space-y-6">
      {/* Header & Search */}
      <div className="card p-6 sm:p-8">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-3 py-1 text-xs font-semibold text-teal">
          <HelpCircle className="h-3.5 w-3.5" />
          HireMeToday Knowledge Base
        </div>

        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-primary sm:text-3xl">
          Frequently Asked Questions
        </h1>
        <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted sm:text-sm">
          Find clear answers on candidate profiles, job category notifications, pending application drafts,
          passport verification, visa acquisition, travel documents, and hiring experts.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-8">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search questions (e.g. passport, visa, KYC, job alerts, cookies)..."
              className="input-field pl-9"
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-4">
            <button
              type="button"
              onClick={openChat}
              className="btn-primary w-full py-2.5 text-xs"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Ask Live Support
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        {categories.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {['All', ...categories].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === cat
                    ? 'bg-teal text-white dark:text-[#121212]'
                    : 'border border-subtle bg-main text-muted hover:text-primary'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* FAQ Accordion List */}
      <div className="space-y-3">
        {loading ? (
          <div className="card p-10 text-center text-xs text-muted">Loading FAQs...</div>
        ) : filteredFaqs.length === 0 ? (
          <EmptyState
            icon={HelpCircle}
            title="No matching FAQs found"
            description="Try a different keyword or start a live chat with the HireMeToday support team."
            action={
              <button type="button" onClick={openChat} className="btn-secondary text-xs">
                Open Live Support Chat
              </button>
            }
          />
        ) : (
          filteredFaqs.map((faq) => {
            const isOpen = openId === faq.id;
            return (
              <div key={faq.id} className="card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : faq.id)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 p-5 text-left hover:bg-main/60 transition"
                >
                  <div>
                    <span className="inline-block rounded-md bg-teal-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal">
                      {faq.category}
                    </span>
                    <h2 className="mt-1.5 text-sm font-bold text-primary">{faq.question}</h2>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-teal transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-subtle bg-main px-5 py-4 text-xs leading-relaxed text-muted sm:text-sm">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Quick Action Cards */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card flex items-center justify-between gap-4 p-5">
          <div>
            <h3 className="text-sm font-bold text-primary">Need Passport or Visa Support?</h3>
            <p className="mt-1 text-xs text-muted">
              Verify your passport, acquire a visa, prepare travel documents, or apply for a new passport.
            </p>
          </div>
          <Link to="/travel-services" className="btn-secondary shrink-0 text-xs">
            <Globe2 className="h-3.5 w-3.5" />
            Travel Center
          </Link>
        </div>

        <div className="card flex items-center justify-between gap-4 p-5">
          <div>
            <h3 className="text-sm font-bold text-primary">Looking to Hire Vetted Specialists?</h3>
            <p className="mt-1 text-xs text-muted">
              Submit your employer staffing requirements directly to our recruitment administration desk.
            </p>
          </div>
          <Link to="/hiring" className="btn-primary shrink-0 text-xs">
            <Users className="h-3.5 w-3.5" />
            Find an Expert
          </Link>
        </div>
      </div>
    </div>
  );
}
