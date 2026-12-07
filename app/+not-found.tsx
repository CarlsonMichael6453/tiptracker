import { router } from "expo-router";
import { Button, Muted, Screen, Title } from "../src/ui/components";

/**
 * Unmatched route. The built-in expo-router fallback linked back to "/"
 * as a plain web path, which dropped the base path (/apron-pocket) the
 * GitHub Pages build is served under and landed on a second 404.
 * Going through the router keeps the base path (experiments.baseUrl).
 */
export default function NotFound() {
  return (
    <Screen>
      <Title>Not here</Title>
      <Muted>This page could not be found. It might have been moved, renamed, or deleted.</Muted>
      <Button label="Go back" onPress={() => router.replace("/")} />
    </Screen>
  );
}
