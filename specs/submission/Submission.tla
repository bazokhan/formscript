---------------------------- MODULE Submission ----------------------------
(***************************************************************************)
(* The submission and concurrent-write protocol of §11, model-checked.      *)
(*                                                                          *)
(* Three parties: a client that submits and retries, a network that can     *)
(* lose the answer to a request, and a server that holds the records and    *)
(* the document version. The model asks two questions of that protocol:     *)
(*                                                                          *)
(*   NoDoubleSubmit  one identity is recorded once, however many times the  *)
(*                   client retries or the network loses the answer         *)
(*   NoLostUpdate    two writes that started from the same version cannot   *)
(*                   both be accepted                                        *)
(*                                                                          *)
(* The two booleans are what a broken implementation looks like: with       *)
(* Dedupe = FALSE the server records a retried identity twice, and with     *)
(* CheckVersion = FALSE it accepts a write whose base version is stale. The *)
(* configs MCNoDedupe and MCNoVersion are expected to fail, which is what   *)
(* shows these invariants are not vacuous.                                  *)
(*                                                                          *)
(* This is design-level checking: it says the protocol has these properties *)
(* in the model. It does not say the TypeScript or the Kotlin code           *)
(* implements this model; that is FORM-63's job.                            *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS Clients,        \* the clients that submit
          Identities,     \* the identities a client may use
          MaxVersion,     \* the highest document version the model explores
          Dedupe,         \* whether the server recognises a repeated identity
          CheckVersion    \* whether the server refuses a stale base version

None == "none"
Bodies == {"a", "b"}

VARIABLES ledger,     \* the identities the server accepted, in order
          store,      \* the record held for each identity
          committed,  \* the base version of each accepted write, in order
          docVersion, \* the version of the document
          inflight,   \* the requests on the wire
          told        \* the (client, identity) pairs the client has an answer for

vars == <<ledger, store, committed, docVersion, inflight, told>>

TypeOK ==
  /\ ledger \in Seq(Identities)
  /\ store \in [Identities -> Bodies \cup {None}]
  /\ committed \in Seq(0..MaxVersion)
  /\ docVersion \in 0..MaxVersion
  /\ inflight \in Seq([client : Clients, id : Identities, body : Bodies, base : 0..MaxVersion])
  /\ told \in SUBSET (Clients \X Identities)

Bound == Len(ledger) <= 4 /\ Len(inflight) <= 2

Init ==
  /\ ledger = <<>>
  /\ store = [i \in Identities |-> None]
  /\ committed = <<>>
  /\ docVersion = 0
  /\ inflight = <<>>
  /\ told = {}

RemoveAt(s, n) == [k \in 1..(Len(s) - 1) |-> IF k < n THEN s[k] ELSE s[k + 1]]

InFlightFor(s, c) == \E k \in DOMAIN s : s[k].client = c

(***************************************************************************)
(* A client sends a submission under an identity. It may send it again as   *)
(* often as it likes until it has an answer, which is what a retry after a  *)
(* timeout looks like from the server's side.                               *)
(***************************************************************************)
Submit(c, i, b) ==
  /\ <<c, i>> \notin told
  /\ ~InFlightFor(inflight, c)
  /\ Len(inflight) < 2
  /\ inflight' = Append(inflight, [client |-> c, id |-> i, body |-> b, base |-> docVersion])
  /\ UNCHANGED <<ledger, store, committed, docVersion, told>>

(***************************************************************************)
(* The network loses the answer to a request that is in flight: the request *)
(* is gone and the client was never told what happened to it.               *)
(***************************************************************************)
Lose(n) ==
  /\ n \in DOMAIN inflight
  /\ inflight' = RemoveAt(inflight, n)
  /\ UNCHANGED <<ledger, store, committed, docVersion, told>>

(***************************************************************************)
(* The server answers a request. A repeated identity is answered with what  *)
(* is already stored and records nothing new. A write whose base version is *)
(* not the current version is refused. Anything else is accepted.           *)
(***************************************************************************)
Respond(n) ==
  /\ n \in DOMAIN inflight
  /\ LET r == inflight[n] IN
     /\ IF Dedupe /\ store[r.id] # None
        THEN UNCHANGED <<ledger, store, committed, docVersion>>
        ELSE IF CheckVersion /\ r.base # docVersion
             THEN UNCHANGED <<ledger, store, committed, docVersion>>
             ELSE /\ ledger' = Append(ledger, r.id)
                  /\ store' = [store EXCEPT ![r.id] = r.body]
                  /\ committed' = Append(committed, r.base)
                  /\ docVersion' = docVersion + 1
     /\ inflight' = RemoveAt(inflight, n)
     /\ told' = told \cup {<<r.client, r.id>>}

Next ==
  \/ \E c \in Clients, i \in Identities, b \in Bodies : Submit(c, i, b)
  \/ \E n \in DOMAIN inflight : Lose(n)
  \/ \E n \in DOMAIN inflight : Respond(n)

Spec == Init /\ [][Next]_vars

(***************************************************************************)
(* The properties.                                                          *)
(***************************************************************************)
NoDoubleSubmit ==
  \A m, n \in DOMAIN ledger : ledger[m] = ledger[n] => m = n

NoLostUpdate ==
  \A m, n \in DOMAIN committed : m # n => committed[m] # committed[n]

VersionCountsWrites ==
  docVersion = Len(committed)

StoredIsAccepted ==
  \A i \in Identities : store[i] # None => \E k \in DOMAIN ledger : ledger[k] = i

=============================================================================
