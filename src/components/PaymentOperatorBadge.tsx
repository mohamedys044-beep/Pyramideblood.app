import React from 'react';
import type { PaymentOperator } from '../shared/pyramideLogic';

interface PaymentOperatorBadgeProps {
  operator: PaymentOperator;
  size?: 'sm' | 'md';
}

export const PaymentOperatorBadge: React.FC<PaymentOperatorBadgeProps> = ({
  operator,
  size = 'md',
}) => {
  const boxClass = size === 'sm' ? 'h-8 w-12' : 'h-9 w-14';

  switch (operator) {
    case 'mtn_momo':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border-2 border-[#FFD400] bg-[#FFCC00] px-1 shadow-[0_0_10px_rgba(255,204,0,0.45)]`}
          aria-label="Logo original MTN Mobile Money"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="MTN MoMo">
            <rect width="64" height="40" rx="6" fill="#FFCC00" />
            <ellipse cx="32" cy="14" rx="24" ry="10.5" fill="#FFCC00" stroke="#000000" strokeWidth="2.4" />
            <text
              x="32"
              y="18"
              textAnchor="middle"
              fill="#000000"
              fontSize="11"
              fontWeight="900"
              fontFamily="Arial, sans-serif"
              letterSpacing="-0.5"
            >
              MTN
            </text>
            <rect x="10" y="26.5" width="44" height="10" rx="3" fill="#004F9F" />
            <text
              x="32"
              y="34"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="8.2"
              fontWeight="900"
              fontFamily="Arial, sans-serif"
            >
              MoMo
            </text>
          </svg>
        </span>
      );

    case 'orange_money':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-orange-300 bg-[#FF7900] px-1 shadow-sm`}
          aria-label="Logo original Orange Money"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="Orange Money">
            <rect width="64" height="40" rx="6" fill="#FF7900" />
            {/* Signature opposing arrows */}
            <path d="M12 14 H32 L26 8 H33 L41 16 L33 24 H26 L32 18 H12 Z" fill="#FFFFFF" />
            <path d="M52 24 H32 L38 30 H31 L23 22 L31 14 H38 L32 20 H52 Z" fill="#111111" />
            <text
              x="32"
              y="36.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="7"
              fontWeight="800"
              fontFamily="Arial, sans-serif"
            >
              Orange Money
            </text>
          </svg>
        </span>
      );

    case 'moov_money':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-sky-300 bg-[#0066B3] px-1 shadow-sm`}
          aria-label="Logo original Moov Money"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="Moov Money">
            <rect width="64" height="40" rx="6" fill="#0066B3" />
            <circle cx="17" cy="18" r="9.5" fill="#FF6600" />
            <path d="M12.5 22 V14 L17 18.5 L21.5 14 V22" stroke="#FFFFFF" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <text
              x="44"
              y="18.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10"
              fontWeight="900"
              fontFamily="Arial, sans-serif"
            >
              moov
            </text>
            <rect x="28" y="23" width="31" height="10" rx="3" fill="#FF6600" />
            <text
              x="43.5"
              y="30.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="7.2"
              fontWeight="800"
              fontFamily="Arial, sans-serif"
            >
              money
            </text>
          </svg>
        </span>
      );

    case 'tmoney':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-yellow-300 bg-[#FFD400] px-1 shadow-sm`}
          aria-label="Logo Mixx by Yas T-Money"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="T-Money">
            <rect width="64" height="40" rx="6" fill="#FFD400" />
            <rect x="6" y="6" width="52" height="17" rx="4" fill="#0B2D7A" />
            <text x="32" y="18" textAnchor="middle" fill="#FFD400" fontSize="10" fontWeight="900" fontFamily="Arial, sans-serif">
              Mixx
            </text>
            <text x="32" y="34" textAnchor="middle" fill="#0B2D7A" fontSize="8.5" fontWeight="900" fontFamily="Arial, sans-serif">
              T-Money
            </text>
          </svg>
        </span>
      );

    case 'flooz':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-orange-300 bg-[#0057A8] px-1 shadow-sm`}
          aria-label="Logo Flooz Moov Togo"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="Flooz">
            <rect width="64" height="40" rx="6" fill="#0057A8" />
            <text x="32" y="21" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="900" fontFamily="Arial, sans-serif">
              flooz
            </text>
            <rect x="14" y="26" width="36" height="9" rx="3" fill="#FF6600" />
            <text x="32" y="33" textAnchor="middle" fill="#FFFFFF" fontSize="6.8" fontWeight="800" fontFamily="Arial, sans-serif">
              MOOV TG
            </text>
          </svg>
        </span>
      );

    case 'telecel_cash':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-red-300 bg-[#E60000] px-1 shadow-sm`}
          aria-label="Logo Telecel Cash Ghana"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="Telecel Cash">
            <rect width="64" height="40" rx="6" fill="#E60000" />
            <text x="32" y="19" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="900" fontFamily="Arial, sans-serif">
              telecel
            </text>
            <rect x="12" y="24" width="40" height="10" rx="3" fill="#FFFFFF" />
            <text x="32" y="32" textAnchor="middle" fill="#E60000" fontSize="7.6" fontWeight="900" fontFamily="Arial, sans-serif">
              CASH
            </text>
          </svg>
        </span>
      );

    case 'airtel_money':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-red-300 bg-[#ED1C24] px-1 shadow-sm`}
          aria-label="Logo Airtel Money"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="Airtel Money">
            <rect width="64" height="40" rx="6" fill="#ED1C24" />
            <text x="32" y="19" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="900" fontFamily="Arial, sans-serif">
              airtel
            </text>
            <rect x="11" y="24" width="42" height="10" rx="3" fill="#FFFFFF" />
            <text x="32" y="32" textAnchor="middle" fill="#ED1C24" fontSize="7.6" fontWeight="900" fontFamily="Arial, sans-serif">
              money
            </text>
          </svg>
        </span>
      );

    case 'mpesa':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-emerald-300 bg-[#2CA01C] px-1 shadow-sm`}
          aria-label="Logo M-Pesa"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="M-Pesa">
            <rect width="64" height="40" rx="6" fill="#2CA01C" />
            <rect x="5" y="7" width="54" height="26" rx="4" fill="#FFFFFF" />
            <text x="32" y="24.5" textAnchor="middle" fill="#2CA01C" fontSize="11.5" fontWeight="900" fontFamily="Arial, sans-serif">
              M-PESA
            </text>
          </svg>
        </span>
      );

    case 'opay':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-emerald-300 bg-[#1DCF9F] px-1 shadow-sm`}
          aria-label="Logo OPay Nigeria"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="OPay">
            <rect width="64" height="40" rx="6" fill="#1DCF9F" />
            <text x="32" y="20" textAnchor="middle" fill="#12183C" fontSize="13.5" fontWeight="900" fontFamily="Arial, sans-serif">
              OPay
            </text>
            <text x="32" y="33" textAnchor="middle" fill="#12183C" fontSize="7.4" fontWeight="800" fontFamily="Arial, sans-serif">
              USSD · NG
            </text>
          </svg>
        </span>
      );

    case 'bank_card':
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-500 bg-slate-900 px-1 shadow-sm`}
          aria-label="Logo Cartes e-bancaires Visa Mastercard Verve"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="Carte e-bancaire">
            <rect width="64" height="40" rx="6" fill="#0F172A" />
            <rect x="7" y="9" width="12" height="8" rx="2" fill="#FBBF24" />
            <circle cx="44" cy="13" r="5" fill="#EB001B" opacity="0.95" />
            <circle cx="51" cy="13" r="5" fill="#F79E1B" opacity="0.9" />
            <text x="32" y="32" textAnchor="middle" fill="#FFFFFF" fontSize="7.8" fontWeight="900" fontFamily="Arial, sans-serif">
              VISA · MC · V
            </text>
          </svg>
        </span>
      );

    case 'wave':
    default:
      return (
        <span
          className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-[#1DC4FF] px-1 shadow-sm`}
          aria-label="Logo original Wave Mobile Money"
        >
          <svg viewBox="0 0 64 40" className="h-full w-full" role="img" aria-label="Wave">
            <rect width="64" height="40" rx="6" fill="#1DC4FF" />
            <ellipse cx="19" cy="21" rx="7.5" ry="11" fill="#0F172A" />
            <ellipse cx="19" cy="22.5" rx="4.5" ry="7.5" fill="#FFFFFF" />
            <circle cx="17.2" cy="14" r="1.2" fill="#FFFFFF" />
            <circle cx="20.8" cy="14" r="1.2" fill="#FFFFFF" />
            <polygon points="19,15.5 23,16.5 19,17.8" fill="#F97316" />
            <text
              x="44"
              y="24"
              textAnchor="middle"
              fill="#0F172A"
              fontSize="12"
              fontWeight="900"
              fontFamily="Arial, sans-serif"
            >
              wave
            </text>
          </svg>
        </span>
      );
  }
};
