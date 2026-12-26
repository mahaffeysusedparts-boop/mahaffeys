import { defineHandler } from "nitro";
import { handleCarLeadsWebhook } from "../../../utils/leadsWebhook";

export default defineHandler((event) => handleCarLeadsWebhook(event));
