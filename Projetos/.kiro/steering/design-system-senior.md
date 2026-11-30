---
inclusion: fileMatch
fileMatchPattern: '**/*.{html,scss,css,ts}'
---

# Design System Senior — Tokens e Componentes

Guia de design system da Senior para telas de frontend. Ative estes tokens ao criar
ou ajustar componentes visuais (HTML/SCSS/TS de UI). Prefira sempre os componentes
já existentes das libs `@senior-gestao-pessoas/*` e `@seniorsistemas/*`; use estes
tokens quando precisar estilizar algo fora dos componentes prontos.

## Tipografia

### Fontes
- **Headings**: Inter (títulos e cabeçalhos)
- **Textos/Labels**: Open Sans (corpo de texto, labels, inputs)

### Escala Tipográfica
#### Headings (Inter)
- **h1**: 24px, font-weight 400 (Regular), line-height 150%
- **h2**: 20px, font-weight 400 (Regular), line-height 150%
- **h2-bold**: 20px, font-weight 700 (Bold), line-height 150%
- **h3**: 16px, font-weight 400 (Regular), line-height 150%
- **h3-bold**: 16px, font-weight 700 (Bold), line-height 150%
- **h3-caps**: 16px, font-weight 400 (Regular), line-height 150%, text-transform: uppercase

#### Body Text (Open Sans)
- **label**: 14px, font-weight 400 (Regular), line-height 150%
- **label-bold**: 14px, font-weight 700 (Bold), line-height 150%
- **label-bold-caps**: 14px, font-weight 700 (Bold), line-height 150%, text-transform: uppercase
- **small**: 12px, font-weight 400 (Regular), line-height 150%
- **small-bold**: 12px, font-weight 700 (Bold), line-height 150%
- **small-link**: 12px, font-weight 400 (Regular), line-height 150%

## Cores
### Primárias
- **Primary**: #5B9BD5 (azul médio) - botões primários, links, elementos interativos
- **Secondary**: #718A96 (cinza azulado) - botões secundários, elementos de suporte

### Escala de Cinzas
- **grayscale-100**: #1F2937 (textos principais, overlay de modais)
- **grayscale-90**: #2D3748
- **grayscale-80**: #3F4B5B
- **grayscale-70**: #5A6570 (textos secundários)
- **grayscale-60**: #7A828A
- **grayscale-50**: #9CA3AB
- **grayscale-40**: #B8BFC7 (bordas de inputs)
- **grayscale-30**: #CFD4D9
- **grayscale-20**: #E5E7EB (bordas sutis, divisores)
- **grayscale-10**: #F3F4F6 (background de página)
- **grayscale-5**: #F9FAFB (background alternativo)
- **grayscale-0**: #FFFFFF (cards, modais, inputs)

### Cores de Criticidade (Feedback)
- **Red** (#D94444): erros, ações destrutivas, validações negativas
- **Orange** (#F59E42): alertas, avisos importantes
- **Yellow** (#F5C842): avisos, atenção necessária
- **Blue** (#4A8FCA): informações, dicas
- **Green** (#0FA958): sucesso, confirmações positivas

## Espaçamentos (Spacing)
Sistema baseado em múltiplos de 4px:
- **space-xxsmall**: 4px - entre ícone e texto
- **space-xsmall**: 8px - padding interno de botões pequenos, gap entre botões
- **space-small**: 12px - entre label e input, gap entre botões em modais
- **space-default**: 16px - espaçamento padrão entre elementos
- **space-medium**: 20px - entre campos de formulário
- **space-xmedium**: 24px - padding interno de cards e modais
- **space-big**: 32px - entre seções dentro de um card
- **space-xbig**: 40px - separação entre cards
- **space-xxbig**: 48px
- **space-huge**: 56px
- **space-xhuge**: 64px
- **space-xxhuge**: 72px - margens de página

## Border Radius
- **radius-xxsmall**: 1px
- **radius-xsmall**: 2px
- **radius-small**: 3px
- **radius-medium**: 4px - inputs, botões padrão
- **radius-big**: 6px - botões destacados, modais
- **radius-xxbig**: 10px - modais maiores
- **radius-huge**: 15px - cards e containers

## Elevações (Shadows)
- **dp-04**: sombra interna para inputs pressionados
- **dp01-dp02**: cards e containers em repouso
- **dp03-dp04**: cards em hover
- **dp06-dp08**: dropdowns e tooltips
- **dp09-dp12**: modais pequenos e médios
- **dp16**: modais grandes e dialogs importantes
- **dp24**: elementos de máxima prioridade

## Componentes

### Botões
#### Primary Button
- Background: #5B9BD5 (primary)
- Texto: #FFFFFF (branco)
- Font: Open Sans, 14px, font-weight 400
- Padding: 12px 24px (vertical: space-small, horizontal: space-xmedium)
- Border-radius: 4px (radius-medium)
- Hover: background escurecido (~10%)
- Sombra: dp02

#### Secondary Button
- Background: #718A96 (secondary)
- Texto: #FFFFFF (branco)
- Font: Open Sans, 14px, font-weight 400
- Padding: 12px 24px
- Border-radius: 4px
- Hover: background escurecido (~10%)

#### Tertiary Button (Text Only)
- Background: transparente
- Texto: #5B9BD5 (primary)
- Font: Open Sans, 14px, font-weight 400
- Padding: 12px 16px
- Border-radius: 4px
- Hover: background #F3F4F6 (grayscale-10)

### Inputs (Text Fields)
- Background: #FFFFFF
- Border: 1px solid #B8BFC7 (grayscale-40)
- Border-radius: 4px (radius-medium)
- Padding: 12px 16px
- Font: Open Sans, 14px
- Placeholder: #9CA3AB (grayscale-50)
- Focus: border #5B9BD5, outline azul sutil
- Ícones: 20px, posicionados à esquerda com 12px de margem
- Helper text: Open Sans, 12px, #7A828A (grayscale-60), posicionado abaixo com 4px de margem

### Select/Dropdown
- Igual ao input padrão
- Ícone de chevron à direita
- Dropdown: background branco, sombra dp06, border-radius 4px

### Date Picker
- Input padrão com ícone de calendário à direita
- Popup do calendário com sombra dp08

### Cards/Containers
- Background: #FFFFFF
- Border-radius: 6px (radius-big) ou 10px (radius-xxbig)
- Padding: 24px (space-xmedium) a 32px (space-big)
- Sombra: dp02 em repouso, dp04 em hover
- Margin-bottom: 24px entre cards

### Tabelas
#### Header
- Background: #F9FAFB (grayscale-5)
- Texto: Open Sans, 14px, font-weight 700, uppercase
- Padding: 12px 16px
- Border-bottom: 1px solid #E5E7EB
- Ícones de ordenação: 16px, #7A828A

#### Linhas
- Background: #FFFFFF
- Border-bottom: 1px solid #E5E7EB
- Padding: 12px 16px
- Hover: background #F9FAFB
- Texto: Open Sans, 14px, #1F2937

#### Ações Inline
- Ícones: 20px, #5A6570
- Hover: #5B9BD5
- Espaçamento entre ícones: 12px

#### Expansão de Linha
- Ícone +: à esquerda, 20px
- Transição suave ao expandir
- Conteúdo expandido com background #F9FAFB

### Modal/Dialog
#### Overlay (Backdrop)
- Background: rgba(31, 41, 55, 0.6) - grayscale-100 com 60% opacity
- Position: fixed, cobre toda a tela
- z-index: 1000

#### Container do Modal
- Background: #FFFFFF
- Border-radius: 6px (radius-big) ou 10px (radius-xxbig)
- Sombra: dp12 ou dp16 (dependendo da importância)
- Max-width: 500px (modais pequenos) a 800px (modais grandes)
- Centralizado: position fixed, top/left 50%, transform translate(-50%, -50%)
- z-index: 1001

#### Header do Modal
- Título: Inter, 16px, font-weight 400, uppercase, color: #1F2937
- Botão fechar (X): 24x24px, color: #5A6570, hover: #1F2937
- Alinhamento: título à esquerda, botão X à direita
- Padding: 24px
- Border-bottom: 1px solid #E5E7EB (grayscale-20) - opcional

#### Body do Modal
- Texto: Open Sans, 14px, color: #1F2937
- Line-height: 150%
- Padding: 24px
- Max-height: 60vh (com scroll se necessário)

#### Footer do Modal
- Padding: 24px
- Border-top: 1px solid #E5E7EB (opcional)
- Botões alinhados à direita
- Ordem: Terciário → Secundário → Primário
- Gap entre botões: 8-12px (space-xsmall ou space-small)

### Barra de Busca
- Input padrão
- Ícone de lupa à direita
- Placeholder: "Digite ou busque pela lupa"
- Width: flexível, min-width 200px

### Seções (Section Title)
- Título: Inter, 16px, uppercase, font-weight 400, #1F2937
- Margin-bottom: 16px

## Layout
### Background de Página
- Background principal: #F3F4F6 (grayscale-10) ou #F9FAFB (grayscale-5)

### Header/Title Module
- Background: #FFFFFF
- Padding: 20px 24px
- Sombra: dp01
- Título: Inter, 24px (h1)
- Ações alinhadas à direita com 12px de espaçamento entre elas

### Grid e Espaçamentos
- Container principal: max-width 1440px, padding lateral 24px
- Gap entre colunas: 24px
- Gap entre seções: 32px

## Princípios de Design
1. **Consistência**: Use sempre os tokens definidos (cores, espaçamentos, tipografia)
2. **Hierarquia Visual**: Títulos em Inter, textos em Open Sans
3. **Feedback Visual**: Hover states em todos os elementos interativos
4. **Acessibilidade**: Contraste mínimo 4.5:1 para textos
5. **Responsividade**: Adaptar espaçamentos em telas menores
6. **Elevação**: Usar sombras para indicar hierarquia e interatividade
7. **Modais**: Sempre com overlay escuro, centralizados, com botão de fechar
