import { defineHandler } from "nitro";
import { clientIpForPin } from "../../../utils/pinLogin";
import { pinAllowedCidrs, pinSignInAllowed } from "../../../utils/clientNetwork";

/** Tells the login screen whether to show PIN. The PIN endpoint checks again. */
export default defineHandler((event) => {
  return { pinSignIn: pinSignInAllowed(clientIpForPin(event), pinAllowedCidrs()) };
});
