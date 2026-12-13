/** Comum a todas as páginas: fontes servidas pelo próprio site (sem Google), estilo e consentimento. */
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/fraunces/600.css";
import "@fontsource/fraunces/700.css";
import "@fontsource/fraunces/600-italic.css";
import "@fontsource/outfit/800.css";
import "./estilo.css";

import { iniciarConsentimento } from "./consentimento";
import { registrarVisita } from "./visitas";

iniciarConsentimento();
registrarVisita();
