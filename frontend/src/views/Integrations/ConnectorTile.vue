<template>
    <span class="cx-tile" :class="[`cx-tile--${size}`, { 'cx-tile--logo': logo }]" aria-hidden="true">
        <img v-if="logo" :src="logo" alt="" class="cx-tile__logo" draggable="false" />
        <span v-else class="cx-tile__initials">{{ initials }}</span>
    </span>
</template>

<script setup>
import { computed } from "vue";
import canva from "@/assets/images/connectors/canva.svg";
import dropbox from "@/assets/images/connectors/dropbox.svg";
import github from "@/assets/images/connectors/github.svg";
import google from "@/assets/images/connectors/google.svg";
import hubspot from "@/assets/images/connectors/hubspot.svg";
import notion from "@/assets/images/connectors/notion.svg";
import slack from "@/assets/images/connectors/slack.svg";
import supabase from "@/assets/images/connectors/supabase.svg";
import upwork from "@/assets/images/connectors/upwork.svg";
import wisprflow from "@/assets/images/connectors/wisprflow.png";
import amplitude from "@/assets/images/connectors/amplitude.svg";
import cloudflare from "@/assets/images/connectors/cloudflare.svg";
import gitlab from "@/assets/images/connectors/gitlab.svg";
import huggingface from "@/assets/images/connectors/huggingface.svg";
import lucid from "@/assets/images/connectors/lucid.svg";
import miro from "@/assets/images/connectors/miro.svg";
import mixpanel from "@/assets/images/connectors/mixpanel.svg";
import neon from "@/assets/images/connectors/neon.svg";
import posthog from "@/assets/images/connectors/posthog.svg";
import postman from "@/assets/images/connectors/postman.svg";
import railway from "@/assets/images/connectors/railway.svg";
import webflow from "@/assets/images/connectors/webflow.svg";
import wix from "@/assets/images/connectors/wix.svg";
import context7 from "@/assets/images/connectors/context7.svg";
import exa from "@/assets/images/connectors/exa.svg";
import firecrawl from "@/assets/images/connectors/firecrawl.svg";
import make from "@/assets/images/connectors/make.svg";
import microsoftLearn from "@/assets/images/connectors/microsoft_learn.svg";
import n8n from "@/assets/images/connectors/n8n.svg";
import render from "@/assets/images/connectors/render.svg";
import zapier from "@/assets/images/connectors/zapier.svg";
import zoho from "@/assets/images/connectors/zoho.svg";
import ahrefs from "@/assets/images/connectors/ahrefs.svg";
import attio from "@/assets/images/connectors/attio.svg";
import fireflies from "@/assets/images/connectors/fireflies.png";
import gmail from "@/assets/images/connectors/gmail.svg";
import googledocs from "@/assets/images/connectors/googledocs.svg";
import googlesheets from "@/assets/images/connectors/googlesheets.svg";
import googleslides from "@/assets/images/connectors/googleslides.svg";
import googletasks from "@/assets/images/connectors/googletasks.svg";
import granola from "@/assets/images/connectors/granola.svg";
import jotform from "@/assets/images/connectors/jotform.png";
import klaviyo from "@/assets/images/connectors/klaviyo.png";
import vercel from "@/assets/images/connectors/vercel.svg";
import zoom from "@/assets/images/connectors/zoom.svg";
import { initialsOf } from "./connectorCatalog";

defineOptions({ name: "ConnectorTile" });

/* A custom server brings the picture its address shows the world, or keeps its initials. */
const LOGOS = Object.freeze({
    canva, dropbox, github, google, hubspot, notion, slack, supabase, upwork, wisprflow,
    amplitude, cloudflare, gitlab, huggingface, lucid, miro, mixpanel, neon, posthog, postman, railway, webflow, wix,
    context7, exa, firecrawl, make, microsoft_learn: microsoftLearn, n8n, zapier, zoho_mail: zoho, zoho_crm: zoho,
    render,
    ahrefs, attio, fireflies, gmail, googledocs, googlesheets, googleslides, googletasks, granola, jotform, klaviyo, vercel, zoom,
});

const props = defineProps({
    provider: { type: String, required: true },
    name: { type: String, default: "" },
    size: { type: String, default: "md" },
    icon: { type: String, default: "" }
});

const logo = computed(() => LOGOS[props.provider] || props.icon);
const initials = computed(() => initialsOf(props.name || props.provider));
</script>

<style scoped>
.cx-tile { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: var(--r-card); background: var(--brand-tint); color: var(--brand); overflow: hidden; }
.cx-tile--lg { width: 44px; height: 44px; }
.cx-tile--logo { background: var(--logo-plate); border: 1px solid var(--hairline); }
.cx-tile__logo { width: 22px; height: 22px; object-fit: contain; }
.cx-tile--lg .cx-tile__logo { width: 26px; height: 26px; }
.cx-tile__initials { font: 600 13px/1 var(--font-ui); letter-spacing: .02em; }
.cx-tile--lg .cx-tile__initials { font-size: 15px; }
</style>
