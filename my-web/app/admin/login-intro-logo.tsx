"use client";

import Image from "next/image";

export function LoginIntroLogo() {
  return <Image className="login-intro-logo" src="/logo.png" alt="" width={300} height={121}
    sizes="(max-width: 700px) 11.5rem, 21rem" loading="eager"
    onLoad={({ currentTarget }) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      currentTarget.animate([
        { transform: "translateX(-35%)", opacity: 0 },
        { transform: "translateX(0)", opacity: 1 },
      ], { duration: 2400, easing: "ease-in-out" });
    }} />;
}
