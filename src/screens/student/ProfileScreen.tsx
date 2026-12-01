import React from 'react';
import { Mail, Lock, LogOut, ShieldCheck, User as UserIcon, Hash } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getLoginId } from '../../types/models';

interface ProfileScreenProps {
  onOpenChangeEmail: () => void;
  onOpenChangePassword: (loginId: string) => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onOpenChangeEmail,
  onOpenChangePassword,
}) => {
  const { currentUser, logout } = useAuth();

  if (!currentUser) return null;

  const loginId = getLoginId(currentUser);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="glass-olive rounded-[28px] p-6 sm:p-8 flex items-center gap-5">
        <div className="w-16 h-16 rounded-full bg-[#26241E] text-[#E6D5B8] font-editorial text-3xl font-bold flex items-center justify-center shrink-0 shadow-sm">
          {currentUser.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#6E6756] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 text-[#3E5C45]" />
            {currentUser.role} Account
          </span>
          <h1 className="font-editorial text-4xl font-bold text-[#1F1E19] truncate">
            {currentUser.name}
          </h1>
          <p className="text-xs font-medium text-[#4A483F] truncate mt-0.5">{loginId}</p>
        </div>
      </div>

      <div className="glass-olive rounded-[28px] p-6 sm:p-7 space-y-4">
        <h2 className="font-editorial text-2xl font-bold text-[#1F1E19]">Account Details</h2>

        <div className="space-y-3">
          <div className="rounded-2xl bg-[#EAE5D9]/65 border border-[#DED9CC] p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <UserIcon className="w-4 h-4 text-[#6E6756] shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-[#6E6756] font-semibold">
                  Full Name
                </p>
                <p className="text-sm font-semibold text-[#1F1E19] truncate">{currentUser.name}</p>
              </div>
            </div>
          </div>

          {currentUser.registerNumber && (
            <div className="rounded-2xl bg-[#EAE5D9]/65 border border-[#DED9CC] p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <Hash className="w-4 h-4 text-[#6E6756] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-[#6E6756] font-semibold">
                    Register Number
                  </p>
                  <p className="text-sm font-semibold text-[#1F1E19] truncate">
                    {currentUser.registerNumber}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-[#EAE5D9]/65 border border-[#DED9CC] p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Mail className="w-4 h-4 text-[#6E6756] shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-[#6E6756] font-semibold">
                  Verified Email
                </p>
                <p className="text-sm font-semibold text-[#1F1E19] truncate">
                  {currentUser.email || 'Not configured'}
                </p>
              </div>
            </div>
            <button
              onClick={onOpenChangeEmail}
              className="px-4 py-2 rounded-full bg-[#26241E] hover:bg-[#1F1E19] text-[#F7F5EE] text-xs font-semibold shrink-0 cursor-pointer"
            >
              Change
            </button>
          </div>

          <div className="rounded-2xl bg-[#EAE5D9]/65 border border-[#DED9CC] p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Lock className="w-4 h-4 text-[#6E6756] shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider text-[#6E6756] font-semibold">
                  Password
                </p>
                <p className="text-sm font-semibold text-[#1F1E19]">••••••••••••</p>
              </div>
            </div>
            <button
              onClick={() => onOpenChangePassword(loginId)}
              className="px-4 py-2 rounded-full bg-[#EAE5D9] hover:bg-[#DFD9C9] border border-[#C9C2B2] text-[#1F1E19] text-xs font-semibold shrink-0 cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <button
        onClick={logout}
        className="w-full py-3.5 rounded-full bg-[#26241E] hover:bg-[#1F1E19] text-[#F7F5EE] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
      >
        <LogOut className="w-4 h-4" />
        Sign Out
      </button>
    </div>
  );
};
