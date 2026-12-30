/** Entry of the static build for itch.io. No router, no sign-in, no server: only the drop. */
import { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { DropletApp } from "@/components/droplet-app";
import { firstLang, showLang } from "@/i18n/lang";
import { AppErrorComponent } from "@/lib/error-component";
import { safeStorage } from "@/ui/safe-storage";

class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    return this.state.error ? <AppErrorComponent error={this.state.error} reset={() => this.setState({ error: null })} /> : this.props.children;
  }
}

/** The words come before the first picture, so nothing flashes in another language. */
async function start() {
  await showLang(firstLang(safeStorage, navigator.languages?.length ? navigator.languages : [navigator.language ?? ""]));
  createRoot(document.getElementById("root")!).render(
    <Guard>
      <DropletApp />
    </Guard>,
  );
}
void start();
