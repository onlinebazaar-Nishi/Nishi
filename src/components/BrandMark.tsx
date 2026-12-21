import nishiLogo from '../assets/images/nishi_logo.png';

export function BrandMark({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <img
      src={nishiLogo}
      alt="NISHI"
      className={`${className} rounded-xl object-cover bg-black select-none`}
    />
  );
}
