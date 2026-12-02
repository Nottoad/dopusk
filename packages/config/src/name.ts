export const PRODUCT_NAME = "dopusk" as const;
export const ENV_PREFIX = `${PRODUCT_NAME.toUpperCase()}_` as const;
export const METRICS_PREFIX = `${PRODUCT_NAME}_` as const;
export const DB_APP_ROLE = `${PRODUCT_NAME}_app` as const;
export const IMAGE_NAME = PRODUCT_NAME;
export const CONTAINER_IMAGE = `ghcr.io/nottoad/${PRODUCT_NAME}` as const;

export const PRODUCT_IDENTITY = {
  productName: PRODUCT_NAME,
  envPrefix: ENV_PREFIX,
  metricsPrefix: METRICS_PREFIX,
  dbAppRole: DB_APP_ROLE,
  imageName: IMAGE_NAME,
  containerImage: CONTAINER_IMAGE,
} as const;
