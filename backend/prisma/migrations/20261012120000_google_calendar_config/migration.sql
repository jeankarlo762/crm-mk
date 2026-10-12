-- Credenciais do Google Calendar configuráveis pela tela de Configurações (segredo criptografado)
CREATE TABLE "GoogleCalendarSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "clientId" TEXT,
    "clientSecretEnc" TEXT,
    "redirectUri" TEXT,
    "appUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleCalendarSettings_pkey" PRIMARY KEY ("id")
);
