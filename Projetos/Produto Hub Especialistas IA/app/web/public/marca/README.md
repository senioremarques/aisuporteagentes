# Marca Senior no Hub de Especialistas IA

Assets OFICIAIS copiados dos repositórios da Senior (registrado em 10/11/2026, pedido do Evan).
Não redesenhar: se precisar de outra versão, buscar o original.

| Arquivo | Origem | Uso no Hub |
|---|---|---|
| `senior-logo.svg` | `Repositorios/Plataforma Senior X/snr-senior-platform-authentication-ui/images/logosenior.svg` (tela de login oficial) | Logo verde (símbolo + "Senior") |
| `senior-logo-branco.svg` | `Repositorios/Plataforma Senior X/snr-agentx-service/tools/agentx-console/public/senior-logo-white.svg` | Logo branco (rodapé sobre o degradê) |
| `senior-simbolo.svg` | Os 2 traços originais do símbolo de `senior-logo-branco.svg` (só recorte e cor #12A885) | Favicon e marca d'água |

## Paleta oficial (fonte: `Repositorios/Plataforma Senior X/snr-senior-design-tokens/lib/tokens/senior_colors.dart`)

| Token | Cor |
|---|---|
| primaryColor (= 600) | #0E866A |
| 100 / 200 / 300 / 400 | #D0EEE7 / #A0DCCE / #71CBB6 / #41B99D |
| 500 (logo) | #12A885 |
| 700 / 800 / 900 | #0B6550 / #074335 / #04221B |
| Degradê primário | #5288B6 → #00C89A |

No Hub, esses valores ficam nos tokens `--senior-*` de `app/web/src/styles.scss`.

Pendente: o banner "É mais que tecnologia. É Senior." enviado pelo Evan no chat não existe como arquivo;
o rodapé do Hub usa o degradê oficial + logo branco. Para usar o banner original, salvar aqui como
`senior-banner.png` e ajustar o rodapé.
