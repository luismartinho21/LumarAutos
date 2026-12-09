<p align="center">
  <img src="./icons/logo.png" alt="LumarAutos" width="320" />
</p>

# LumarAutos — Histórico do Carro por Matrícula (PWA)

Aplicação web instalável (PWA) e 100% offline para gerir, por **matrícula**, tudo o que já trocaste e o que tens de trocar no teu carro: revisões, manutenções, substituições de peças, quilometragem, custos, fotos de faturas e alertas (Revisão, IPO, IUC, Seguro, Distribuição).

## Funcionalidades

- **Acesso e registo por matrícula**: insere a matrícula no topo (`00-AA-00`) para abrir imediatamente o histórico desse carro ou criar um novo veículo.
- **Pré-configurado para o Peugeot 407 1.6 (2006)**: pronto para definires a matrícula real e os km atuais e começares logo a registar.
- **Histórico (O que já troquei)**: linha temporal completa com pesquisa, filtros por categoria/ano, oficina, notas técnicas e fotos de faturas comprimidas em `IndexedDB`.
- **A Trocar & Alertas (O que tenho de trocar)**: lista de peças pendentes e lembretes por data e/ou km, com botão **Já troquei** que regista automaticamente no histórico e renova o ciclo seguinte.
- **Anomalias Detetadas**: registo de sintomas, luzes de aviso, códigos de erro OBD-II, gravidade (*Baixa*, *Média*, *Crítica*), fotos e estado (*Aberta* / *Resolvida*), com ações rápidas para passar para *A Trocar* ou marcar como *Resolvida* direto no histórico.
- **Custos & Quilometragem**: gráficos em SVG de despesas por ano, por categoria e evolução de quilometragem.
- **Relatórios & Backup**: livro de revisões imprimível / PDF, exportação CSV para Excel e backup/restauro completo em JSON.

## Instalar no telemóvel

Publicando via **GitHub Pages** ou **Vercel**, basta abrir o link HTTPS no browser do telemóvel (Chrome/Safari) e escolher **Adicionar ao ecrã principal**.

## Testar localmente

```bash
npx serve .
```
(ou `python3 -m http.server 8080`).
