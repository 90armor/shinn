// Runs before the page becomes interactive, so before Next's own listeners
// (instrumentation-client.md).
import { listenForBack } from "@/components/backButton";

listenForBack();
