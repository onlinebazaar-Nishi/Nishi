export function BrandMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="18" cy="18" r="16.5" stroke="#D8B898" strokeOpacity="0.45" strokeWidth="1" />
      <path
        d="M22.8 11.4C18.2 11.1 14.3 14.4 13.9 18.9C13.6 23.4 17 27.3 21.5 27.6C18.3 28.4 14.9 27.2 12.8 24.5C10 20.8 10.6 15.6 14.2 12.7C16.6 10.8 19.9 10.4 22.8 11.4Z"
        fill="#D8B898"
      />
      <circle cx="23.5" cy="17.5" r="2.1" fill="#B83254" />
    </svg>
  );
}
