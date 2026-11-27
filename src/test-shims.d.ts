// The PlanCard test draws the card with the web build of React Native and React DOM. Neither ships types.
declare module "react-native-web";
declare module "react-dom/server" {
  export function renderToStaticMarkup(element: unknown): string;
}
