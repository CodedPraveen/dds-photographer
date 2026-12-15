"use client";

import dynamic from "next/dynamic";

const CardsMotion = dynamic(() => import("./CardsMotion"), { ssr: false });

export function CardsHeroClient({ pictures }) {
  return <CardsMotion pictures={pictures} />;
}
