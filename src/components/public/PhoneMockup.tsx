import { Bot, Home, MapPin, Route, Settings, Users } from 'lucide-react';
/** CSS phone frame that previews the real app dashboard. Decorative only. */
export default function PhoneMockup({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`relative mx-auto w-[250px] select-none sm:w-[270px] ${className}`}>
      <div className="rounded-[2.4rem] bg-[#1d0710] p-2.5 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.12)]">
        <div className="relative overflow-hidden rounded-[1.9rem] bg-[#f8f1ee]" style={{ height: 500 }}>
          <div className="absolute left-1/2 top-2 h-4 w-20 -translate-x-1/2 rounded-full bg-[#1d0710]" />
          <div className="bg-hero px-4 pb-4 pt-9 text-white">
            <p className="text-[11px] text-brand-50">Good evening</p>
            <p className="font-display text-lg font-bold leading-tight">You are prepared.</p>
          </div>
          <div className="-mt-1 space-y-3 px-3 pt-3">
            <div className="flex items-center gap-3 rounded-2xl bg-[#fffdfc] p-3 shadow-card">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-red-700 text-sm font-bold text-white shadow-[0_0_0_6px_rgba(185,28,28,0.15)]">SOS</span>
              <div>
                <p className="text-xs font-bold text-[#480818]">Emergency SOS</p>
                <p className="text-[10px] leading-snug text-[#682838]">Hold to start. You review and send.</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                [Users, 'Contacts'],
                [Route, 'Journey'],
                [MapPin, 'Places'],
              ].map(([Icon, label]) => {
                const I = Icon as typeof Users;
                return (
                  <div key={label as string} className="flex flex-col items-center gap-1 rounded-2xl bg-[#fffdfc] py-3 shadow-card">
                    <span className="icon-tile !h-8 !w-8 !rounded-xl">
                      <I className="h-4 w-4" />
                    </span>
                    <span className="text-[10px] font-semibold text-[#480818]">{label as string}</span>
                  </div>
                );
              })}
            </div>
            <div className="flex items-start gap-2 rounded-2xl bg-[#fffdfc] p-3 shadow-card">
              <span className="icon-tile !h-8 !w-8 !rounded-xl">
                <Bot className="h-4 w-4" />
              </span>
              <p className="text-[10px] leading-snug text-[#682838]">
                <strong className="text-[#480818]">Girl AI</strong>
                <br />
                I am here. What would you like to talk through?
              </p>
            </div>
            <div className="rounded-2xl bg-[#fffdfc] p-3 shadow-card">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold text-[#480818]">Journey home</p>
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-[9px] font-semibold text-green-900">Active</span>
              </div>
              <p className="mt-1 text-[10px] text-[#682838]">Next check-in in 15 min</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#f3e3e0]">
                <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#7a1f35] to-[#c98f74]" />
              </div>
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 flex justify-around border-t border-black/5 bg-[#fffdfc] px-3 py-2.5 text-[#682838]">
            <Home className="h-4 w-4" />
            <Users className="h-4 w-4" />
            <span className="-mt-5 flex h-9 w-9 items-center justify-center rounded-full bg-red-700 text-[9px] font-bold text-white shadow-lg">SOS</span>
            <Bot className="h-4 w-4" />
            <Settings className="h-4 w-4" />
          </div>
        </div>
      </div>
    </div>
  );
}
