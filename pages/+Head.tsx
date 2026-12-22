// https://vike.dev/Head

import logoUrl from "../assets/logo.svg";

import { ColorSchemeScript } from "@mantine/core";

export default function HeadDefault() {
  return (
    <>
      <link rel="icon" href={logoUrl} />
      <ColorSchemeScript defaultColorScheme="dark" />
      <style dangerouslySetInnerHTML={{ __html: 'html,body{background:#1a1b1e;margin:0}' }} />
    </>
  );
}
