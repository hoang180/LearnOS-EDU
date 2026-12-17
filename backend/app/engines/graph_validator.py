from typing import List, Dict, Any, Tuple
import networkx as nx
from app.schemas.graph import ConceptExtractionItem, PrerequisiteExtractionItem, KnowledgeGraphExtractionResult


class GraphValidatorEngine:
    """
    Engine kiểm định và chuẩn hóa Đồ thị Tri thức (Knowledge Graph):
    - Đảm bảo đồ thị luôn là một Directed Acyclic Graph (DAG) không có chu trình.
    - Tự động bẻ gãy chu trình bằng cách loại bỏ cạnh có độ tin cậy thấp nhất.
    - Tính toán thứ tự học tự nhiên (Topological Sort).
    - Xác định các khái niệm nút cổ chai (Bottlenecks).
    """

    @classmethod
    def validate_and_sanitize_graph(
        cls,
        raw_result: KnowledgeGraphExtractionResult
    ) -> Tuple[List[ConceptExtractionItem], List[PrerequisiteExtractionItem], List[str]]:
        """
        Kiểm tra và chuẩn hóa danh sách concepts và prerequisites:
        1. Lọc bỏ các cạnh tham chiếu đến concept không tồn tại.
        2. Loại bỏ self-loops (A -> A).
        3. Phát hiện và phá vỡ chu trình (Cycles) để đảm bảo DAG.
        4. Trả về (valid_concepts, valid_prerequisites, topological_order).
        """
        # Map slug to concept
        concept_map = {c.slug: c for c in raw_result.concepts}
        
        # 1. Lọc cạnh hợp lệ
        valid_edges: List[PrerequisiteExtractionItem] = []
        for edge in raw_result.prerequisites:
            # Bỏ qua nếu concept không tồn tại
            if edge.source_slug not in concept_map or edge.target_slug not in concept_map:
                continue
            # Bỏ qua self-loop
            if edge.source_slug == edge.target_slug:
                continue
            valid_edges.append(edge)

        # 2. Xây dựng đồ thị NetworkX DiGraph
        G = nx.DiGraph()
        for slug in concept_map.keys():
            G.add_node(slug)

        for edge in valid_edges:
            G.add_edge(edge.source_slug, edge.target_slug, confidence=edge.confidence_score, data=edge)

        # 3. Phá vỡ chu trình nếu có (Cycle Breaking)
        # Sử dụng simple_cycles để tìm và gỡ cạnh yếu nhất trong chu trình
        while not nx.is_directed_acyclic_graph(G):
            cycles = list(nx.simple_cycles(G))
            if not cycles:
                break
            
            # Chọn chu trình đầu tiên
            cycle = cycles[0]
            # Tìm cạnh có confidence_score thấp nhất trong chu trình này
            min_conf = float('inf')
            edge_to_remove = None
            
            for i in range(len(cycle)):
                u = cycle[i]
                v = cycle[(i + 1) % len(cycle)]
                conf = G[u][v].get("confidence", 1.0)
                if conf < min_conf:
                    min_conf = conf
                    edge_to_remove = (u, v)

            if edge_to_remove:
                G.remove_edge(*edge_to_remove)

        # 4. Thu thập danh sách cạnh cuối cùng sau khi bẻ chu trình
        sanitized_edges: List[PrerequisiteExtractionItem] = []
        for u, v in G.edges():
            edge_data = G[u][v]["data"]
            sanitized_edges.append(edge_data)

        # 5. Tính Topological Sort (Thứ tự học tự nhiên)
        try:
            topological_order = list(nx.topological_sort(G))
        except nx.NetworkXUnfeasible:
            # Fallback nếu vẫn còn lỗi
            topological_order = list(concept_map.keys())

        return list(concept_map.values()), sanitized_edges, topological_order

    @classmethod
    def identify_bottleneck_concepts(cls, concepts: List[str], edges: List[Tuple[str, str]]) -> Dict[str, Any]:
        """
        Xác định các khái niệm là nút thắt quan trọng (có nhiều khái niệm sau phụ thuộc vào nó).
        """
        G = nx.DiGraph()
        G.add_nodes_from(concepts)
        G.add_edges_from(edges)

        out_degrees = dict(G.out_degree())
        sorted_bottlenecks = sorted(out_degrees.items(), key=lambda x: x[1], reverse=True)
        return {
            "bottlenecks": [{"slug": slug, "dependent_count": count} for slug, count in sorted_bottlenecks if count > 0]
        }
