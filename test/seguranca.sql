\set ON_ERROR_STOP 0
insert into auth.users(id,email,raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','a@x.com','{"nome":"Pedro"}'),
 ('22222222-2222-2222-2222-222222222222','b@x.com','{"nome":"Ana"}');
select id, nome from profiles;
-- como Pedro
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false), set_config('request.jwt.claim.role','authenticated',false);
insert into times(user_id,nome) values ('11111111-1111-1111-1111-111111111111','Tabajara FC');
-- criar time de outra pessoa (deve falhar)
insert into times(user_id,nome) values ('22222222-2222-2222-2222-222222222222','Hack FC');
-- tentar mudar patrimonio (deve falhar por permissão de coluna)
update times set patrimonio=9999;
-- posição errada (deve falhar)
update times set titulares='{"GOL":["FLA-pedro"]}';
-- escalação válida parcial
update times set titulares='{"GOL":["FLA-rossi"],"ATA":["FLA-pedro","PAL-vitor-roque","CRU-kaio-jorge"]}', capitao='FLA-pedro';
-- estourar orçamento (deve falhar)
update times set titulares='{"GOL":["FLA-rossi"],"MEI":["FLA-arrascaeta","FLA-paqueta","CRU-gerson"],"ATA":["FLA-pedro","PAL-vitor-roque","CRU-kaio-jorge"],"ZAG":["FLA-leo-ortiz","PAL-gustavo-gomez"],"LAT":["FLA-varela","PAL-piquerez"]}';
-- reserva mais caro que titular (deve falhar)
update times set reservas='{"ATA":["x"]}';
update times set reservas='{"GOL":"PAL-carlos-miguel"}';
update times set reservas='{"GOL":"CHA-anderson"}';
select nome, patrimonio, titulares, reservas, capitao from times;
-- ligas
insert into ligas(nome) values ('Liga da Firma') returning codigo \gset
select * from liga_membros;
-- Ana entra pelo código
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select * from times; -- não vê o time do Pedro
select count(*) as ligas_visiveis_antes from ligas;
select entrar_liga(:'codigo');
insert into times(user_id,nome) values ('22222222-2222-2222-2222-222222222222','tabajara fc'); -- nome repetido? unique é case-sensitive
insert into times(user_id,nome) values ('22222222-2222-2222-2222-222222222222','Ana United');
select * from ranking((select id from ligas limit 1));
update profiles set is_admin=true; -- deve falhar
update regras set pontos=99 where chave='G'; -- não é admin: 0 linhas
select pontos from regras where chave='G';
-- mercado fechado
reset role;
update estado set status='fechado';
set role authenticated;
update times set esquema='4-4-2';
reset role;
update estado set status='aberto', fechamento=now()-interval '1 minute';
set role authenticated;
update times set esquema='4-4-2';
update times set nome='Ana FC'; -- nome pode mudar com mercado fechado
reset role;
update estado set fechamento=null;
select nome, esquema from times;
