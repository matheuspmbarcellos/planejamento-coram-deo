# Planejamento Coram Deo

Portal de planejamento e aprovação de materiais de Inglês da Escola Cristã Genebra (unidades Icaraí e São Francisco).

- Site estático (GitHub Pages) + Supabase (login, banco e arquivos).
- `config.js`: endereço e chave pública do Supabase. A chave pública pode ficar aqui; quem protege os dados são as regras do banco.
- `supabase/schema.sql`: tabelas, regras de acesso por função (professor, planejador, coordenação) e pasta de arquivos.
