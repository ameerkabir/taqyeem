import { createController } from "remix/router";
import { routes } from "../routes.ts";
import { HomePage } from "./home-page.tsx";
import { PrivacyPage } from "./privacy-page.tsx";

export default createController(
  { home: routes.home, privacy: routes.privacy },
  {
    actions: {
      home(context) {
        return context.render(
          <HomePage i18n={context.i18n} deleted={context.url.searchParams.has("deleted")} />,
        );
      },
      privacy(context) {
        return context.render(<PrivacyPage i18n={context.i18n} />);
      },
    },
  },
);
