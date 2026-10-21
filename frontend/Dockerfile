# Frontend image: serves the built SPA and reverse-proxies /api to the api
# component (M7 ticket §5.2). One container, one web component.
#
# Stage 1 — build the SPA with Vite (tsc -b && vite build → dist/).

FROM node:24 AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2 — nginx serves dist/ and proxies /api → ${API_UPSTREAM} (injected
# at deploy via the nginx image's envsubst templates).

FROM nginx:alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf.template /etc/nginx/templates/default.conf.template

# No custom CMD needed: the official nginx image entrypoint renders templates
# from /etc/nginx/templates/*.template into /etc/nginx/conf.d/ using envsubst
# (API_UPSTREAM is set per-environment, see infra/app-spec.yml / docker-compose).
