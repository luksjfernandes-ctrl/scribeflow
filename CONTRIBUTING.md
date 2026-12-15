# Guia de Contribuição - ScribeFlow

Bem-vindo ao **ScribeFlow**, o santuário para criação e organização intelectual. Este projeto foi concebido sob os princípios da *Architecture of Reason (AoR)*, priorizando velocidade, profundidade e rigor técnico.

## Requisitos
- **Node.js**: 20.19+ ou 22.12+ (o Vite 8 exige; o CI usa o Node 22).
- **npm**: v9 ou superior.
- **Supabase Account**: Necessário para persistência em nuvem e autenticação.

## Setup do Supabase
Para rodar o projeto com suporte a nuvem, você deve:
1. Criar um projeto no [Supabase Dashboard](https://supabase.com).
2. Na aba **SQL Editor**, execute o `supabase_schema.sql` da raiz do repositório (pode rodar de novo sem estragar nada).
3. Habilite o provedor de **Email/Password** em *Authentication > Providers*.
4. O `supabase_schema.sql` já liga o **Row Level Security (RLS)**: cada usuário só acessa os próprios dados.

## Como Rodar Localmente
1. Clone o repositório.
2. Copie o `.env.example` para `.env.local` e preencha as variáveis do Supabase.
3. Instale as dependências:
   ```bash
   npm ci
   ```
4. Inicie o servidor de desenvolvimento (porta 3000):
   ```bash
   npm run dev
   ```
5. Antes de abrir um PR, rode o mesmo que o CI:
   ```bash
   npm run lint && npm test && npm run build
   ```

## Estrutura de Pastas
- `src/components`: Componentes UI modulares (Small, Focus, SRP).
- `src/hooks`: Lógica de estado e integração com Supabase.
- `src/lib`: Configurações de bibliotecas externas (Supabase Client, Utils).
- `src/utils`: Funções auxiliares compartilhadas.
- `src/types`: Definições de tipos TypeScript rigorosos.

## Princípios de Código
- **Tipagem Estrita**: Sem o uso de `any` injustificado.
- **Nomenclatura**: Variáveis e funções em **Inglês** descritivo.
- **Documentação**: Documentos e READMEs em **Português**.
- **Erros**: Tratamento obrigatório com `try-catch` e mensagens amigáveis em português para o usuário.

---
*"Quem controla as narrativas controla o mundo."*
