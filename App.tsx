

import { useState, useEffect } from 'react';
import HomePage from './HomePage';
import AdminPanel from './components/AdminPanel';
import PopupModal from './components/PopupModal';



export default function App() {
  const [showAdmin, setShowAdmin] = useState(false);
  const [showPopup, setShowPopup] = useState(false);

  // 팝업 표시 여부 확인
  useEffect(() => {
    const dismissed = localStorage.getItem('yeoyeo_popup_dismissed');
    const today = new Date().toISOString().split('T')[0];
    if (dismissed !== today) {
      // 페이지 로드 후 잠시 대기 후 팝업 표시
      const timer = setTimeout(() => setShowPopup(true), 800);
      return () => clearTimeout(timer);
    }
  }, []);

  // 관리자 패널 해시 감지
  useEffect(() => {
    const checkHash = () => {
      if (window.location.hash === '#admin') {
        setShowAdmin(true);
      }
    };

    checkHash();
    window.addEventListener('hashchange', checkHash);

    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  return (
    <>
      <HomePage />
      {/* 여여부동산 홈페이지 바로가기 (모든 화면에 고정) */}
      <a
        href="https://dudu10.mycafe24.com/"
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-36 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E9C75A] via-[#D4AF37] to-[#B8941F] px-5 py-3 text-sm font-extrabold text-[#0F172A] shadow-[0_10px_28px_rgba(212,175,55,0.45)] ring-1 ring-white/60 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(212,175,55,0.6)] active:translate-y-0"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5" />
        </svg>
        여여부동산 홈페이지
      </a>
      {showAdmin && <AdminPanel onClose={() => { setShowAdmin(false); window.location.hash = ''; }} />}
      {showPopup && <PopupModal onClose={() => setShowPopup(false)} />}
    </>
  );
}
