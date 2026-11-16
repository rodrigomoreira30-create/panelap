/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    // Gerador de .xlsx da exportação da Agenda: carregado direto de node_modules no servidor,
    // sem passar pelo webpack.
    serverComponentsExternalPackages: ['exceljs'],
    // instrumentationHook: true, // temporariamente desabilitado - bug no Next.js 14.2.35 com middleware
  },
};

export default nextConfig;
