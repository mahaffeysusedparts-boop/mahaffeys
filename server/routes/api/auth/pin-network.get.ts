import { defineHandler } from "nitro";
import { pinAllowedCidrs, pinSignInAllowed } from "../../../utils/clientNetwork";
import { clientIpForPin } from "../../../utils/pinLogin";

export default defineHandler((event) => {
  return { pinSignIn: pinSignInAllowed(clientIpForPin(event), pinAllowedCidrs()) };
});
