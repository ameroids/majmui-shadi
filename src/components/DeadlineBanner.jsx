import { useState, useEffect } from 'react'

export default function DeadlineBanner({ targetDate = '2026-11-28T23:59:59+05:30' }) {
  const [timeLeft, setTimeLeft] = useState(calculateTimeLeft())

  function calculateTimeLeft() {
    const diff = new Date(targetDate) - new Date()
    if (diff <= 0) {
      return { isLocked: true, days: 0, hours: 0, minutes: 0, seconds: 0 }
    }
    return {
      isLocked: false,
      days: Math.floor(diff / (1000 * 60 * 60 * 24)),
      hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((diff / 1000 / 60) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    }
  }

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft())
    }, 1000)
    return () => clearInterval(timer)
  }, [targetDate])

  if (timeLeft.isLocked) {
    return (
      <div className="mb-6 rounded-xl border border-rose-300 bg-gradient-to-r from-rose-50 via-rose-100/60 to-rose-50 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-rose-200 text-rose-700 flex items-center justify-center text-xl shrink-0">
              🔒
            </div>
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-rose-900">
                The portal is locked for new entries now
              </h3>
              <p className="text-xs sm:text-sm text-rose-700 mt-0.5">
                The deadline of 28th November at 11:59 PM has passed. Please contact your TNC coordinator if you need assistance.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center text-xs font-semibold px-3 py-1.5 rounded-full bg-rose-200 text-rose-900 border border-rose-300">
            Entry Closed
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="mb-6 rounded-xl border border-amber-300/80 bg-gradient-to-r from-amber-50 via-amber-100/50 to-amber-50 p-4 sm:p-5 shadow-xs">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-200 text-amber-800 flex items-center justify-center text-xl shrink-0 mt-0.5">
            ⏳
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display text-base sm:text-lg font-bold text-amber-950">
                Portal Deadline Reminder
              </span>
              <span className="text-[11px] font-semibold bg-amber-200/90 text-amber-900 px-2 py-0.5 rounded-full border border-amber-300">
                Closing on 28 Nov, 11:59 PM
              </span>
            </div>
            <p className="text-xs sm:text-sm text-amber-800/90 mt-0.5">
              Please finalize adding all your invitees before midnight. The portal is going to be locked for new entries on 28th November.
            </p>
          </div>
        </div>

        {/* Live Timer Badges */}
        <div className="flex items-center justify-center gap-2 shrink-0 self-center md:self-auto">
          <div className="flex flex-col items-center bg-white/90 border border-amber-300 rounded-lg px-2.5 py-1.5 min-w-[50px] shadow-2xs">
            <span className="font-mono text-lg sm:text-xl font-bold text-emerald-deep leading-tight">
              {String(timeLeft.days).padStart(2, '0')}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-ink/50">Days</span>
          </div>
          <span className="font-bold text-amber-800 text-lg">:</span>
          <div className="flex flex-col items-center bg-white/90 border border-amber-300 rounded-lg px-2.5 py-1.5 min-w-[50px] shadow-2xs">
            <span className="font-mono text-lg sm:text-xl font-bold text-emerald-deep leading-tight">
              {String(timeLeft.hours).padStart(2, '0')}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-ink/50">Hours</span>
          </div>
          <span className="font-bold text-amber-800 text-lg">:</span>
          <div className="flex flex-col items-center bg-white/90 border border-amber-300 rounded-lg px-2.5 py-1.5 min-w-[50px] shadow-2xs">
            <span className="font-mono text-lg sm:text-xl font-bold text-emerald-deep leading-tight">
              {String(timeLeft.minutes).padStart(2, '0')}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-ink/50">Mins</span>
          </div>
          <span className="font-bold text-amber-800 text-lg">:</span>
          <div className="flex flex-col items-center bg-white/90 border border-amber-300 rounded-lg px-2.5 py-1.5 min-w-[50px] shadow-2xs">
            <span className="font-mono text-lg sm:text-xl font-bold text-emerald-deep leading-tight">
              {String(timeLeft.seconds).padStart(2, '0')}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-ink/50">Secs</span>
          </div>
        </div>
      </div>
    </div>
  )
}
